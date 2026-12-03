// Голосовая заметка, голосовое сообщение или запись звонка → текст → разбор на факты →
// проверка агентом (каждый пункт можно отключить или исправить) → сохранение.
// Исходная расшифровка сохраняется без изменений.
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { applyParse } from '@/domain/apply';
import { districtsOfCity } from '@/domain/geo';
import { formatMoney } from '@/domain/money';
import { applyContextHints } from '@/domain/nlp/hints';
import { parseNote, propertyLabel, resolvedId, type Mention, type ParseResult, type ParsedFact } from '@/domain/nlp/parse';
import { conversationSummary, summaryText } from '@/domain/nlp/summary';
import { capitalize } from '@/domain/nlp/tokens';
import { clientTitle, quickClient } from '@/domain/ops';
import { addDays, atLocal, dueText, localDate, toLocal } from '@/domain/time';
import type { Currency, Due, VoiceNote } from '@/domain/types';
import { callFunction, callFunctionForm, isServerConfigured } from '@/services/server';
import { useSpeech } from '@/services/speech';
import { getData, useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Field, H2, Row, Screen, Segmented, T } from '@/ui/kit';
import { toast } from '@/ui/toast';

const EXAMPLE_NOTE =
  'С Айжан посмотрели двушку в Асанбае за 82 тысячи долларов. Квартира понравилась, но кухня маленькая. Ищет до 85 тысяч. Завтра после трёх напомни отправить ещё два варианта.';

type Stage = 'input' | 'review' | 'done';
type Kind = VoiceNote['kind'];

export default function VoiceScreen() {
  const params = useLocalSearchParams<{ clientId?: string; propertyId?: string; kind?: Kind }>();
  const update = useStore((s) => s.update);
  const clients = useStore((s) => s.clients);
  const properties = useStore((s) => s.properties);
  const hintClient = clients.find((c) => c.id === params.clientId);
  const hintProperty = properties.find((p) => p.id === params.propertyId);
  const speech = useSpeech();
  const [kind, setKind] = useState<Kind>(params.kind ?? 'dictation');
  const [text, setText] = useState('');
  const [consent, setConsent] = useState(false);
  const [audio, setAudio] = useState<{ name: string; uri: string; file?: Blob } | null>(null);
  const [audioPath, setAudioPath] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage>('input');
  const [result, setResult] = useState<ParseResult | null>(null);
  const [saved, setSaved] = useState<{ summary: string[]; clientIds: string[] } | null>(null);
  const needsConsent = kind !== 'dictation';

  const parse = async () => {
    const transcript = text.trim();
    if (!transcript) return;
    setBusy(true);
    const s = getData();
    const now = new Date();
    let r: ParseResult | null = null;
    if (isServerConfigured()) {
      try {
        r = await callFunction<ParseResult>('parse-note', {
          transcript,
          now: now.toISOString(),
          context: {
            clients: s.clients.map((c) => ({ id: c.id, name: c.name, gender: c.gender })),
            properties: s.properties.map((p) => ({ id: p.id, label: propertyLabel(p), districtId: p.districtId, rooms: p.rooms, price: p.price, currency: p.currency })),
            openShowings: s.showings.filter((x) => x.status === 'planned').map((x) => ({ id: x.id, clientId: x.clientId, propertyId: x.propertyId, startsAt: x.startsAt })),
            openTasks: s.tasks.filter((t) => t.status === 'open').map((t) => ({ id: t.id, title: t.title, clientId: t.clientId })),
            districts: districtsOfCity(s.settings.cityId).map((d) => ({ id: d.id, name: d.name })),
          },
        });
        if (!r?.facts) r = null;
      } catch {
        toast('Сервер разбора недоступен — разобрал на телефоне');
      }
    }
    if (!r) r = parseNote(transcript, { now, clients: s.clients, properties: s.properties, requests: s.requests, showings: s.showings, tasks: s.tasks });
    r = applyContextHints(r, {
      clientId: hintClient?.id,
      clientLabel: hintClient ? clientTitle(hintClient) : undefined,
      propertyId: hintProperty?.id,
      propertyLabel: hintProperty ? propertyLabel(hintProperty) : undefined,
    });
    setResult(r);
    setStage('review');
    setBusy(false);
  };

  const transcribeFile = async () => {
    if (!audio) return;
    if (!isServerConfigured()) {
      toast('Расшифровка аудио выполняется на сервере, он не подключён. Вставьте текст вручную.');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      if (Platform.OS === 'web' && audio.file) form.append('audio', audio.file, audio.name);
      else form.append('audio', { uri: audio.uri, name: audio.name, type: 'audio/mpeg' } as unknown as Blob);
      form.append('language', 'ru');
      form.append('kind', kind);
      form.append('consent', String(needsConsent ? consent : false));
      // подсказки распознавателю: имена клиентов (кыргызские имена — в оригинальном написании)
      form.append('keywords', Array.from(new Set(getData().clients.map((c) => c.name.split(' ')[0]))).slice(0, 50).join('|'));
      const r = await callFunctionForm<{ text: string; audioPath?: string }>('transcribe', form);
      setText(r.text);
      setAudioPath(r.audioPath);
    } catch (e) {
      toast(`Не удалось расшифровать: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!result) return;
    const now = new Date();
    const summary = kind !== 'dictation' ? summaryText(conversationSummary(result, now)) : undefined;
    let out: ReturnType<typeof applyParse> | null = null;
    update((s) => {
      out = applyParse(s, result, now, kind, { consentConfirmed: needsConsent ? consent : undefined, summary, audioUri: audio?.uri, audioPath });
      return out.state;
    });
    const o = out as ReturnType<typeof applyParse> | null;
    const clientIds = Array.from(new Set(result.mentions.filter((m) => m.type === 'client' && m.selectedId).map((m) => m.selectedId!)));
    setSaved({ summary: o?.summary ?? [], clientIds });
    setStage('done');
    toast('Сохранено');
  };

  if (stage === 'done' && saved) {
    return (
      <Screen testID="voice-done">
        <H2>Сохранено</H2>
        <Card tone="primary">
          {saved.summary.map((l, i) => (
            <T key={i}>• {l}</T>
          ))}
          <T small faint>Исходная расшифровка сохранена в истории.</T>
        </Card>
        <Btn testID="voice-go-today" title="На экран «Сегодня»" onPress={() => router.dismissTo('/')} />
        {saved.clientIds.map((id) => {
          const c = clients.find((x) => x.id === id);
          return c ? <Btn key={id} kind="secondary" title={`Карточка: ${clientTitle(c)}`} onPress={() => router.replace(`/client/${id}`)} /> : null;
        })}
        <Btn
          kind="ghost"
          title="Ещё одна заметка"
          onPress={() => {
            setText('');
            setResult(null);
            setSaved(null);
            setAudio(null);
            setAudioPath(undefined);
            setStage('input');
          }}
        />
      </Screen>
    );
  }

  if (stage === 'review' && result) {
    return <Review result={result} setResult={setResult} kind={kind} onBack={() => setStage('input')} onSave={save} />;
  }

  return (
    <Screen testID="voice-screen">
      <Segmented
        value={kind}
        onChange={(v) => setKind(v)}
        options={[
          { value: 'dictation', label: 'Диктовка' },
          { value: 'voice_message', label: 'Голосовое' },
          { value: 'call_recording', label: 'Звонок' },
        ]}
      />
      {hintClient || hintProperty ? (
        <Card>
          <T small sub>Заметка будет привязана к:</T>
          {hintClient ? <T bold>👤 {clientTitle(hintClient)}</T> : null}
          {hintProperty ? <T bold>🏠 {propertyLabel(hintProperty)}</T> : null}
        </Card>
      ) : null}

      {kind === 'dictation' ? (
        <Card style={{ alignItems: 'center', gap: 10 }}>
          <Pressable
            testID="record-button"
            accessibilityRole="button"
            accessibilityLabel={speech.listening ? 'Остановить запись' : 'Начать запись'}
            onPress={() => (speech.listening ? speech.stop() : speech.start((t) => setText((prev) => (prev ? `${prev} ${t}` : t))))}
            style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: speech.listening ? C.danger : C.primary, alignItems: 'center', justifyContent: 'center' }}
          >
            <T style={{ fontSize: 40 }}>{speech.listening ? '■' : '🎙'}</T>
          </Pressable>
          <T sub>{speech.listening ? speech.interim || 'Говорите…' : speech.supported === 'none' ? 'Распознавание речи здесь недоступно' : 'Нажмите и говорите'}</T>
          {speech.error ? <Banner tone="warn" text={speech.error} /> : null}
        </Card>
      ) : (
        <Card>
          <T bold>{kind === 'call_recording' ? 'Запись звонка' : 'Голосовое сообщение клиента'}</T>
          <Pressable testID="consent" onPress={() => setConsent((v) => !v)} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }} accessibilityRole="checkbox" accessibilityState={{ checked: consent }}>
            <T style={{ fontSize: 20 }}>{consent ? '☑' : '☐'}</T>
            <T style={{ flex: 1 }} small>
              {kind === 'call_recording'
                ? 'Собеседник знает о записи, и у меня есть разрешение использовать её для работы.'
                : 'У меня есть разрешение использовать это сообщение для работы.'}
            </T>
          </Pressable>
          <Row wrap>
            <Btn
              small
              kind="secondary"
              title={audio ? `Файл: ${audio.name}` : 'Выбрать аудиофайл'}
              disabled={!consent}
              onPress={async () => {
                const r = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
                if (r.canceled || !r.assets?.[0]) return;
                const a = r.assets[0];
                setAudio({ name: a.name, uri: a.uri, file: (a as unknown as { file?: Blob }).file });
              }}
            />
            {audio ? <Btn small title="Расшифровать" loading={busy} disabled={!consent} onPress={transcribeFile} /> : null}
          </Row>
          <T small faint>
            Файлы записей хранятся в закрытом хранилище сервера с доступом только у вас. {isServerConfigured() ? '' : 'Сервер не подключён — вставьте текст расшифровки вручную.'}
          </T>
        </Card>
      )}

      <Field
        testID="voice-text"
        label="Текст"
        value={text}
        onChangeText={setText}
        multiline
        placeholder="Например: «С Айжан посмотрели двушку в Асанбае… Завтра после трёх напомни отправить ещё два варианта»"
        hint="Можно надиктовать микрофоном клавиатуры телефона или исправить распознанный текст."
      />
      <Row wrap>
        <Btn testID="voice-example" small kind="ghost" title="Вставить пример" onPress={() => setText(EXAMPLE_NOTE)} />
        {text ? <Btn small kind="ghost" title="Очистить" onPress={() => setText('')} /> : null}
      </Row>
      <Btn testID="voice-parse" title="Разобрать" icon="✨" onPress={parse} loading={busy} disabled={!text.trim() || (needsConsent && !consent)} />
      <T small faint>Ничего не сохраняется, пока вы не проверите разбор.</T>
    </Screen>
  );
}

// ── Проверка разбора ─────────────────────────────────────────────────

function Review({ result, setResult, kind, onBack, onSave }: { result: ParseResult; setResult: (r: ParseResult) => void; kind: Kind; onBack: () => void; onSave: () => void }) {
  const update = useStore((s) => s.update);
  const clients = useStore((s) => s.clients);
  const properties = useStore((s) => s.properties);
  const now = useMemo(() => new Date(), []);
  const setFact = (id: string, patch: Partial<ParsedFact>) => setResult({ ...result, facts: result.facts.map((f) => (f.id === id ? ({ ...f, ...patch } as ParsedFact) : f)) });
  const select = (key: string, id: string | null) => setResult({ ...result, mentions: result.mentions.map((m) => (m.key === key ? { ...m, selectedId: id } : m)) });
  const label = (key?: string) => {
    const id = resolvedId(result, key);
    if (!id) return undefined;
    const c = clients.find((x) => x.id === id);
    if (c) return `👤 ${clientTitle(c)}`;
    const p = properties.find((x) => x.id === id);
    return p ? `🏠 ${propertyLabel(p)}` : undefined;
  };
  const unresolved = result.mentions.filter((m) => !m.selectedId);
  const accepted = result.facts.filter((f) => f.accepted).length;
  const summary = kind !== 'dictation' ? conversationSummary(result, now) : null;

  const createClient = (m: Mention) => {
    const c = { ...quickClient(capitalize(m.text), new Date()) };
    update((s) => ({ ...s, clients: [c, ...s.clients] }));
    setResult({ ...result, mentions: result.mentions.map((x) => (x.key === m.key ? { ...x, candidates: [...x.candidates, { id: c.id, label: c.name, score: 1, why: ['новый клиент'] }], selectedId: c.id } : x)) });
  };

  return (
    <Screen testID="voice-review">
      <Card>
        <T small sub>Расшифровка (сохраняется как есть) · разбор: {result.engine === 'server' ? 'сервер' : 'на телефоне'}</T>
        <T selectable>{result.transcript}</T>
      </Card>

      {result.mentions.length ? <H2>Кто и что упомянуто</H2> : null}
      {result.mentions.map((m) => (
        <Card key={m.key} tone={m.selectedId ? undefined : 'warn'} testID={`mention-${m.type}`}>
          <T small sub>
            {m.type === 'client' ? 'Клиент' : 'Объект'}: «{m.text}»{m.candidates.length > 1 ? ' — выберите одного' : ''}
          </T>
          <Row wrap gap={6}>
            {m.candidates.map((c, i) => (
              <Chip key={c.id} testID={`cand-${m.type}-${i}`} label={c.label} active={m.selectedId === c.id} onPress={() => select(m.key, c.id)} />
            ))}
            {m.selectedId ? <Chip label="Не привязывать" onPress={() => select(m.key, null)} /> : null}
          </Row>
          {m.candidates.find((c) => c.id === m.selectedId)?.why.length ? <T small faint>Почему: {m.candidates.find((c) => c.id === m.selectedId)!.why.join(', ')}</T> : null}
          {m.type === 'client' && !m.candidates.length ? <Btn small kind="secondary" title={`Создать клиента «${capitalize(m.text)}»`} onPress={() => createClient(m)} /> : null}
        </Card>
      ))}

      <H2>Что сохранить ({accepted})</H2>
      {result.facts.map((f) => (
        <FactCard key={f.id} f={f} setFact={setFact} label={label} now={now} />
      ))}

      {summary ? (
        <Card tone="info">
          <T bold>Сводка разговора</T>
          {summary.lookingFor.length ? <T small>Что искал клиент: {summary.lookingFor.join('; ')}</T> : null}
          {summary.discussed.length ? <T small>Что обсудили: {summary.discussed.join('; ')}</T> : null}
          {summary.agreed.length ? <T small>О чём договорились: {summary.agreed.join('; ')}</T> : null}
          <T small bold>{summary.nextStep}</T>
        </Card>
      ) : null}

      {unresolved.length ? <Banner tone="warn" text="Есть упоминания без привязки. Факты по ним сохранятся только как заметка или не сохранятся — выберите вариант выше." /> : null}
      <Btn testID="voice-save" title={`Сохранить (${accepted})`} onPress={onSave} disabled={!accepted} />
      <Btn kind="ghost" title="Назад к тексту" onPress={onBack} />
    </Screen>
  );
}

const FACT_TITLE: Record<ParsedFact['kind'], string> = {
  showing: '👀 Показ',
  feedback: '💬 Отзыв клиента',
  budget: '💰 Бюджет запроса',
  request_prefs: '🔎 Пожелания к запросу',
  property_price: '🏷 Цена объекта',
  task: '⏰ Задача (вы обещали)',
  suggestion: '💡 Предложение ассистента',
  note: '📝 Заметка',
};

function FactCard({ f, setFact, label, now }: { f: ParsedFact; setFact: (id: string, p: Partial<ParsedFact>) => void; label: (k?: string) => string | undefined; now: Date }) {
  const today = localDate(now);
  const links = [label(f.clientKey), label(f.propertyKey)].filter(Boolean);
  return (
    <Card testID={`fact-${f.kind}`} tone={f.accepted ? 'primary' : undefined} style={!f.accepted ? { opacity: 0.75 } : undefined}>
      <Pressable onPress={() => setFact(f.id, { accepted: !f.accepted })} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityRole="checkbox" accessibilityState={{ checked: f.accepted }} testID={`fact-toggle-${f.kind}`}>
        <T style={{ fontSize: 20 }}>{f.accepted ? '☑' : '☐'}</T>
        <T bold style={{ flex: 1 }}>{FACT_TITLE[f.kind]}</T>
      </Pressable>
      {links.length ? <T small sub>{links.join(' · ')}</T> : null}
      {f.kind === 'showing' ? <T>Показ {f.date === today ? 'сегодня' : f.date}. Отметится в истории клиента.</T> : null}
      {f.kind === 'feedback' ? (
        <View style={{ gap: 6 }}>
          <Segmented
            value={f.sentiment}
            onChange={(v) => setFact(f.id, { sentiment: v } as Partial<ParsedFact>)}
            options={[
              { value: 'liked', label: 'Понравилось' },
              { value: 'mixed', label: 'С оговорками' },
              { value: 'disliked', label: 'Не подошло' },
            ]}
          />
          <Field testID="fact-feedback-reasons" value={f.reasons.join('; ')} onChangeText={(t) => setFact(f.id, { reasons: t.split(';').map((x) => x.trim()).filter(Boolean) } as Partial<ParsedFact>)} placeholder="Замечания через ;" />
        </View>
      ) : null}
      {f.kind === 'budget' ? (
        <View style={{ gap: 6 }}>
          <Row gap={6}>
            <View style={{ flex: 1 }}>
              <Field label="от" keyboardType="numeric" value={f.min ? String(f.min) : ''} onChangeText={(t) => setFact(f.id, { min: Number(t.replace(/\D/g, '')) || undefined } as Partial<ParsedFact>)} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="до" keyboardType="numeric" value={f.max ? String(f.max) : ''} onChangeText={(t) => setFact(f.id, { max: Number(t.replace(/\D/g, '')) || undefined } as Partial<ParsedFact>)} />
            </View>
          </Row>
          <CurrencySwitch value={f.currency} onChange={(c) => setFact(f.id, { currency: c, currencyGuessed: false } as Partial<ParsedFact>)} />
          {f.currencyGuessed ? <T small style={{ color: C.warn }}>Валюта не прозвучала — взял из предыдущей суммы. Проверьте.</T> : null}
          <T small sub>Запрос «{f.requestKind === 'rent' ? 'снять' : 'купить'}»: {[f.min ? `от ${formatMoney(f.min, f.currency)}` : '', f.max ? `до ${formatMoney(f.max, f.currency)}` : ''].filter(Boolean).join(' ')}</T>
        </View>
      ) : null}
      {f.kind === 'request_prefs' ? <T>{[f.rooms?.length ? `${f.rooms.join(' или ')}-комн.` : '', f.districtIds?.length ? `район: ${f.districtIds.join(', ')}` : ''].filter(Boolean).join(', ')}</T> : null}
      {f.kind === 'property_price' ? (
        <View style={{ gap: 6 }}>
          <Field keyboardType="numeric" value={String(f.amount)} onChangeText={(t) => setFact(f.id, { amount: Number(t.replace(/\D/g, '')) || 0 } as Partial<ParsedFact>)} />
          <CurrencySwitch value={f.currency} onChange={(c) => setFact(f.id, { currency: c } as Partial<ParsedFact>)} />
          {f.currentText ? <T small sub>Сейчас в карточке: {f.currentText}</T> : null}
          <Pressable onPress={() => setFact(f.id, { updatePrice: !f.updatePrice } as Partial<ParsedFact>)} style={{ flexDirection: 'row', gap: 8 }}>
            <T>{f.updatePrice ? '☑' : '☐'}</T>
            <T small>Обновить цену в карточке объекта</T>
          </Pressable>
        </View>
      ) : null}
      {f.kind === 'task' ? (
        <View style={{ gap: 6 }}>
          <Field testID="fact-task-title" value={f.title} onChangeText={(t) => setFact(f.id, { title: t } as Partial<ParsedFact>)} />
          <T testID="fact-task-due" bold style={{ color: C.primaryDark }}>⏰ {dueText(f.due, today)}</T>
          <T small faint>{f.due.kind === 'window' ? '«После трёх» — это окно времени, а не точное время.' : f.due.kind === 'exact' ? 'Точное время.' : ''}</T>
          <Row wrap gap={6}>
            {[0, 1, 2].map((n) => (
              <Chip key={n} label={n === 0 ? 'сегодня' : n === 1 ? 'завтра' : 'послезавтра'} onPress={() => setFact(f.id, { due: moveDue(f.due, addDays(today, n)) } as Partial<ParsedFact>)} />
            ))}
          </Row>
          {f.duplicateOfId ? <Banner tone="warn" text="Похожая открытая задача уже есть. По умолчанию не создаю дубль — включите пункт, если нужна ещё одна." /> : null}
        </View>
      ) : null}
      {f.kind === 'suggestion' ? (
        <View style={{ gap: 4 }}>
          <T>{f.title}</T>
          <T small sub>{dueText(f.due, today)} · {f.reason}</T>
          <T small faint>Это не обещание агента: задача создастся, только если отметить пункт. Иначе предложение останется в списке «Ассистент предлагает».</T>
        </View>
      ) : null}
      {f.kind === 'note' ? <Field value={f.text} multiline onChangeText={(t) => setFact(f.id, { text: t } as Partial<ParsedFact>)} /> : null}
      {f.snippet && f.kind !== 'note' ? <T small faint>Фрагмент: «{f.snippet}»</T> : null}
    </Card>
  );
}

function CurrencySwitch({ value, onChange }: { value: Currency; onChange: (c: Currency) => void }) {
  return (
    <Row gap={6}>
      <Chip label="$ USD" active={value === 'USD'} onPress={() => onChange('USD')} />
      <Chip label="сом" active={value === 'KGS'} onPress={() => onChange('KGS')} />
    </Row>
  );
}

/** Перенос срока на другой день с сохранением времени или окна. */
function moveDue(due: Due, date: string): Due {
  if (due.kind === 'exact') {
    const t = toLocal(due.at);
    return { kind: 'exact', at: atLocal(date, t.hh, t.mm).toISOString() };
  }
  if (due.kind === 'window') {
    const a = toLocal(due.start);
    const b = toLocal(due.end);
    return { kind: 'window', start: atLocal(date, a.hh, a.mm).toISOString(), end: atLocal(date, b.hh, b.mm).toISOString() };
  }
  return { kind: 'date', date };
}
