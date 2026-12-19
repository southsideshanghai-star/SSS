// Разбор заметки агента через Claude. Возвращает ту же структуру ParseResult, что и
// локальный разбор в приложении (src/domain/nlp/parse.ts), поэтому экран проверки один.
// Модель только извлекает смысл; идентификаторы, время в UTC, дубли задач и правило
// «думает → только предложение» проверяет и применяет этот код.
import { claudeJson, S } from '../_shared/claude.ts';
import { addDays, atBishkek, bishkekDate, bishkekTime, bishkekWeekday, handler, HttpError, json, requireUser } from '../_shared/http.ts';

interface Ctx {
  clients: { id: string; name: string; gender?: 'f' | 'm' }[];
  properties: { id: string; label: string; districtId?: string; rooms?: number; price?: number; currency?: 'USD' | 'KGS' }[];
  openShowings: { id: string; clientId: string; propertyId: string; startsAt: string }[];
  openTasks: { id: string; title: string; clientId?: string }[];
  districts?: { id: string; name: string }[];
}

type OutFact = { id: string; kind: string; accepted: boolean; snippet: string; clientKey?: string; propertyKey?: string; [k: string]: unknown };

type Due = { kind: 'exact'; at: string } | { kind: 'window'; start: string; end: string } | { kind: 'date'; date: string } | { kind: 'none' };

interface ModelOut {
  mentions: { key: string; type: 'client' | 'property'; text: string; candidate_ids: string[]; selected_id: string | null; why: string }[];
  facts: {
    kind: 'showing' | 'feedback' | 'budget' | 'request_prefs' | 'property_price' | 'task' | 'suggestion' | 'note';
    snippet: string;
    client_key: string | null;
    property_key: string | null;
    date: string | null;
    sentiment: 'liked' | 'disliked' | 'mixed' | null;
    reasons: string[];
    request_kind: 'buy' | 'rent' | null;
    min: number | null;
    max: number | null;
    amount: number | null;
    currency: 'USD' | 'KGS' | null;
    currency_guessed: boolean;
    rooms: number[];
    district_ids: string[];
    title: string | null;
    task_kind: 'call' | 'send' | 'meet' | 'document' | 'followup' | 'other' | null;
    due: { kind: 'exact' | 'window' | 'date' | 'none'; date: string | null; time: string | null; end_time: string | null };
    reason: string | null;
    text: string | null;
  }[];
  district_ids: string[];
}

const SCHEMA = S.obj({
  mentions: S.arr(
    S.obj({
      key: S.str('Короткий ключ упоминания: c0, c1… для клиентов, p0, p1… для объектов'),
      type: S.enum(['client', 'property']),
      text: S.str('Как упоминание прозвучало в тексте, дословно'),
      candidate_ids: S.arr(S.str(), 'id подходящих записей из контекста; пусто, если в базе такого нет'),
      selected_id: S.nullable(S.str('id, если запись определяется однозначно; иначе null')),
      why: S.str('Почему выбраны эти кандидаты, кратко по-русски'),
    }),
  ),
  facts: S.arr(
    S.obj({
      kind: S.enum(['showing', 'feedback', 'budget', 'request_prefs', 'property_price', 'task', 'suggestion', 'note']),
      snippet: S.str('Фрагмент текста, из которого взят факт, дословно'),
      client_key: S.nullable(S.str()),
      property_key: S.nullable(S.str()),
      date: S.nullable(S.str('showing: дата показа YYYY-MM-DD по Бишкеку')),
      sentiment: S.nullable(S.enum(['liked', 'disliked', 'mixed'])),
      reasons: S.arr(S.str(), 'feedback: причины словами клиента/агента'),
      request_kind: S.nullable(S.enum(['buy', 'rent'])),
      min: S.nullable(S.num()),
      max: S.nullable(S.num()),
      amount: S.nullable(S.num('property_price: цена объекта полностью, например 82000')),
      currency: S.nullable(S.enum(['USD', 'KGS'])),
      currency_guessed: S.bool('true, если валюта не прозвучала и выбрана по правилу'),
      rooms: S.arr(S.int()),
      district_ids: S.arr(S.str()),
      title: S.nullable(S.str('task/suggestion: действие в инфинитиве с именем клиента в дательном падеже')),
      task_kind: S.nullable(S.enum(['call', 'send', 'meet', 'document', 'followup', 'other'])),
      due: S.obj({
        kind: S.enum(['exact', 'window', 'date', 'none']),
        date: S.nullable(S.str('YYYY-MM-DD по Бишкеку')),
        time: S.nullable(S.str('HH:MM по Бишкеку: точное время или начало окна')),
        end_time: S.nullable(S.str('HH:MM: конец окна')),
      }),
      reason: S.nullable(S.str('suggestion: почему ассистент предлагает')),
      text: S.nullable(S.str('note: текст заметки')),
    }),
  ),
  district_ids: S.arr(S.str()),
});

function systemPrompt(now: Date, ctx: Ctx): string {
  const today = bishkekDate(now);
  return `Ты разбираешь заметку агента по недвижимости из Бишкека (надиктовку, голосовое сообщение или расшифровку звонка) на факты для CRM. Агент проверит каждый факт перед сохранением.

Сейчас в Бишкеке: ${today}, ${bishkekWeekday(now)}, ${bishkekTime(now)} (UTC+6, без летнего времени).

Правила:
1. Извлекай только то, что сказано. Не придумывай ремонт, вид, документы, торг, согласие собственника, сроки и суммы. Чего нет в тексте — не добавляй.
2. Имена, кыргызские названия и адреса пиши в оригинальном написании, как в тексте или в контексте.
3. Упоминания клиентов и объектов сопоставляй только с записями из контекста. Если подходят несколько клиентов (например, две Айжан), перечисли всех в candidate_ids, selected_id = null, если по тексту нельзя однозначно выбрать. Если в базе нет — candidate_ids пустой. Объект ищи по району, комнатам и цене.
4. Время:
   • «после трёх» — окно: kind=window, time=15:00, end_time=20:00; «до обеда» 09:00–13:00; «после обеда» 14:00–20:00; «утром» 09:00–12:00; «днём» 12:00–17:00; «вечером» 17:00–21:00;
   • «в три», «в 15:30» — точное время: kind=exact;
   • часы 1–7 без «утра» — дневные (13:00–19:00); 8–11 — утренние, если не сказано «вечера»;
   • указан только день — kind=date; срок не прозвучал — kind=none.
5. Деньги: «82 тысячи» = 82000. Цена осмотренного/обсуждаемого объекта — property_price; «ищет до 85», «бюджет до…» — budget (max), «от…» — min. Если валюта не прозвучала: покупка/продажа — USD, аренда — KGS, currency_guessed=true.
6. task — ТОЛЬКО обещание или напоминание для агента: «напомни…», «обещал(а)…», «надо позвонить…», «отправлю…», «перезвоню…». title — действие в инфинитиве с именем клиента в дательном падеже: «Отправить Айжан ещё два варианта». Обещания клиента («он перезвонит», «она пришлёт») — не задача, а note.
7. «Думает», «посоветуется», «возьмёт паузу» — НЕ задача, а suggestion: связаться через два дня в 11:00 (kind=exact), reason — объяснение. Если агент сам пообещал следующий шаг этому клиенту, suggestion не нужен.
8. showing — если показ состоялся («посмотрели», «показал»). feedback — отзыв: liked / disliked / mixed («понравилось, но…» = mixed), reasons — причины («кухня маленькая»).
9. request_prefs — что ищет клиент: комнаты, районы (district_ids из справочника ниже). Всё остальное, что важно агенту, — note.
10. district_ids верхнего уровня — все районы, названные в тексте.

Справочник районов (id: название):
${(ctx.districts ?? []).map((d) => `${d.id}: ${d.name}`).join('\n') || '(не передан)'}`;
}

function contextBlock(ctx: Ctx): string {
  return JSON.stringify({
    clients: ctx.clients.map((c) => ({ id: c.id, name: c.name })),
    properties: ctx.properties.map((p) => ({ id: p.id, label: p.label, districtId: p.districtId, rooms: p.rooms, price: p.price, currency: p.currency })),
    openShowings: ctx.openShowings,
    openTasks: ctx.openTasks,
  });
}

const words = (s: string) => new Set(s.toLowerCase().replace(/ё/g, 'е').split(/[^а-яa-z0-9]+/).filter((w) => w.length > 2));
function overlap(a: string, b: string): number {
  const A = words(a);
  const B = Array.from(words(b));
  if (!A.size || !B.length) return 0;
  let n = 0;
  A.forEach((w) => {
    if (B.some((x) => x === w || x.slice(0, 5) === w.slice(0, 5))) n++;
  });
  return n / Math.min(A.size, B.length);
}

const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s: string | null): s is string => !!s && /^\d{2}:\d{2}$/.test(s);

function toDue(d: ModelOut['facts'][number]['due'], today: string): Due {
  const date = isDate(d.date) ? d.date : today;
  if (d.kind === 'exact' && isTime(d.time)) return { kind: 'exact', at: atBishkek(date, d.time) };
  if (d.kind === 'window' && isTime(d.time)) return { kind: 'window', start: atBishkek(date, d.time), end: atBishkek(date, isTime(d.end_time) ? d.end_time : '20:00') };
  if (d.kind === 'none') return { kind: 'none' };
  return { kind: 'date', date };
}

const fmt = (n: number, c?: string) => `${new Intl.NumberFormat('ru-RU').format(n)} ${c === 'KGS' ? 'сом' : '$'}`;

Deno.serve(handler(async (req) => {
  await requireUser(req);
  const body = (await req.json()) as { transcript?: string; now?: string; context?: Ctx };
  const transcript = (body.transcript ?? '').trim();
  if (!transcript) throw new HttpError(400, 'Пустой текст заметки');
  if (transcript.length > 20000) throw new HttpError(413, 'Текст слишком длинный для одной заметки');
  const ctx: Ctx = { clients: [], properties: [], openShowings: [], openTasks: [], ...(body.context ?? {}) };
  const now = body.now ? new Date(body.now) : new Date();
  const today = bishkekDate(now);

  const out = await claudeJson<ModelOut>({
    system: systemPrompt(now, ctx),
    content: `Контекст CRM (JSON):\n${contextBlock(ctx)}\n\nЗаметка агента:\n«${transcript}»`,
    schema: SCHEMA,
    effort: 'medium',
  });

  // ── Проверка и приведение к ParseResult ──
  const clientById = new Map(ctx.clients.map((c) => [c.id, c]));
  const propById = new Map(ctx.properties.map((p) => [p.id, p]));
  const districtIds = new Set((ctx.districts ?? []).map((d) => d.id));
  const mentions = out.mentions.map((m) => {
    const ids = m.candidate_ids.filter((id) => (m.type === 'client' ? clientById.has(id) : propById.has(id)));
    const selected = m.selected_id && ids.includes(m.selected_id) ? m.selected_id : ids.length === 1 ? ids[0] : null;
    return {
      key: m.key,
      type: m.type,
      text: m.text,
      start: Math.max(0, transcript.indexOf(m.text)),
      candidates: ids.map((id) => ({
        id,
        label: m.type === 'client' ? clientById.get(id)!.name : propById.get(id)!.label,
        score: id === selected ? 1 : 0.5,
        why: [m.why],
      })),
      selectedId: selected,
    };
  });
  const keys = new Set(mentions.map((m) => m.key));
  const keyOf = (k: string | null) => (k && keys.has(k) ? k : undefined);
  const selectedOf = (k?: string) => mentions.find((m) => m.key === k)?.selectedId ?? undefined;

  let n = 0;
  const facts = out.facts.flatMap((f): OutFact[] => {
    const base = { id: `s${Date.now().toString(36)}${(n++).toString(36)}`, snippet: f.snippet, clientKey: keyOf(f.client_key), propertyKey: keyOf(f.property_key) };
    switch (f.kind) {
      case 'showing': {
        const date = isDate(f.date) ? f.date : today;
        const cId = selectedOf(base.clientKey);
        const pId = selectedOf(base.propertyKey);
        const existing = ctx.openShowings.find((s) => s.clientId === cId && (!pId || s.propertyId === pId) && bishkekDate(new Date(s.startsAt)) === date);
        return [{ ...base, kind: 'showing', accepted: true, date, existingShowingId: existing?.id }];
      }
      case 'feedback':
        return [{ ...base, kind: 'feedback', accepted: true, sentiment: f.sentiment ?? 'mixed', reasons: f.reasons.filter(Boolean) }];
      case 'budget':
        if (f.min == null && f.max == null) return [];
        return [{ ...base, kind: 'budget', accepted: true, requestKind: f.request_kind ?? 'buy', min: f.min ?? undefined, max: f.max ?? undefined, currency: f.currency ?? (f.request_kind === 'rent' ? 'KGS' : 'USD'), currencyGuessed: f.currency_guessed || !f.currency }];
      case 'request_prefs':
        return [{ ...base, kind: 'request_prefs', accepted: true, requestKind: f.request_kind ?? 'buy', rooms: f.rooms.length ? f.rooms : undefined, districtIds: f.district_ids.filter((d) => districtIds.has(d)) }];
      case 'property_price': {
        if (f.amount == null) return [];
        const p = propById.get(selectedOf(base.propertyKey) ?? '');
        return [{ ...base, kind: 'property_price', accepted: true, amount: f.amount, currency: f.currency ?? 'USD', currencyGuessed: f.currency_guessed || !f.currency, currentText: p?.price ? fmt(p.price, p.currency) : undefined, updatePrice: !p?.price }];
      }
      case 'task': {
        const title = (f.title ?? '').trim() || 'Связаться с клиентом';
        const due = toDue(f.due, today);
        const cId = selectedOf(base.clientKey);
        const dup = ctx.openTasks.find((t) => (!cId || t.clientId === cId) && overlap(t.title, title) >= 0.6);
        return [{ ...base, kind: 'task', accepted: !dup, title, taskKind: f.task_kind ?? 'other', due, duplicateOfId: dup?.id, setsNextStep: !!base.clientKey }];
      }
      case 'suggestion':
        // предложение ассистента никогда не принимается автоматически
        return [{ ...base, kind: 'suggestion', accepted: false, title: (f.title ?? 'Связаться с клиентом: узнать решение').trim(), due: toDue(f.due.kind === 'none' ? { kind: 'exact', date: addDays(today, 2), time: '11:00', end_time: null } : f.due, today), reason: f.reason ?? 'Клиент думает — стоит напомнить о себе.' }];
      default:
        return [{ ...base, kind: 'note', accepted: true, text: (f.text ?? f.snippet).trim() }];
    }
  });
  // агент сам пообещал шаг этому клиенту — предложение не нужно
  const withTasks = new Set(facts.filter((f) => f.kind === 'task' && f.accepted).map((f) => f.clientKey));
  const cleaned = facts.filter((f) => !(f.kind === 'suggestion' && withTasks.has(f.clientKey)));
  if (!cleaned.length) cleaned.push({ id: 'note0', kind: 'note', accepted: true, snippet: transcript, text: transcript, clientKey: mentions.find((m) => m.type === 'client')?.key, propertyKey: undefined });

  return json({
    transcript, // исходный текст без изменений
    mentions,
    facts: cleaned,
    districtIds: out.district_ids.filter((d) => districtIds.has(d)),
    engine: 'server',
  });
}));
