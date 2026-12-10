// Карточки предложений ассистента. Ничего не сохраняется и не отправляется без нажатия агента:
// заметка — после проверки фактов, показ — после выбора клиента и объекта, текст — агент
// копирует или открывает мессенджер и отправляет сам.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { describeFact, showingWarnings, type Proposal } from '@/domain/assistant';
import { applyParse } from '@/domain/apply';
import { telegramUrl, whatsappUrl } from '@/domain/messages';
import { resolvedId, type Mention, type ParseResult } from '@/domain/nlp/parse';
import { capitalize } from '@/domain/nlp/tokens';
import { clientTitle, quickClient, scheduleShowing } from '@/domain/ops';
import { hhmm, humanDay, localDate } from '@/domain/time';
import { getData, useStore } from '@/store/store';
import { useChat, type ChatMessage } from '@/store/chat';
import { Btn, C, Chip, Row, T } from '@/ui/kit';
import { copy, openUrl } from '@/ui/actions';
import { toast } from '@/ui/toast';

export function ProposalCard({ msg }: { msg: ChatMessage }) {
  const p = msg.reply?.proposal;
  if (!p) return null;
  if (msg.state === 'saved' && msg.outcome) return <Outcome msg={msg} />;
  if (msg.state === 'canceled') return <T small faint>Отменено — ничего не сохранено.</T>;
  if (p.kind === 'note') return <NoteProposal msg={msg} p={p} />;
  if (p.kind === 'showing') return <ShowingProposal msg={msg} p={p} />;
  return <TextProposal p={p} />;
}

function Outcome({ msg }: { msg: ChatMessage }) {
  return (
    <View testID="proposal-saved" style={{ gap: 4, backgroundColor: C.primarySoft, borderRadius: 12, padding: 10 }}>
      <T bold style={{ color: C.primaryDark }}>Сохранено</T>
      {msg.outcome!.lines.map((l, i) => (
        <T key={i} small>
          • {l}
        </T>
      ))}
      <Row wrap gap={6}>
        {msg.outcome!.links.map((l) => (
          <Chip key={l.href} label={`${l.label} →`} onPress={() => router.push(l.href as never)} />
        ))}
      </Row>
    </View>
  );
}

function setProposal(msg: ChatMessage, p: Proposal) {
  useChat.getState().patch(msg.id, { reply: { ...msg.reply!, proposal: p } });
}

// ── Заметка (и новый клиент) ─────────────────────────────────────────

function NoteProposal({ msg, p }: { msg: ChatMessage; p: Extract<Proposal, { kind: 'note' }> }) {
  const update = useStore((s) => s.update);
  const clients = useStore((s) => s.clients);
  const [now] = useState(() => new Date());
  const r = p.result;
  const setResult = (result: ParseResult) => setProposal(msg, { ...p, result });
  const toggle = (id: string) => setResult({ ...r, facts: r.facts.map((f) => (f.id === id ? { ...f, accepted: !f.accepted } : f)) });
  const select = (key: string, id: string) => setResult({ ...r, mentions: r.mentions.map((m) => (m.key === key ? { ...m, selectedId: id } : m)) });
  const createFor = (m: Mention) => {
    const c = quickClient(capitalize(m.text), new Date());
    update((s) => ({ ...s, clients: [c, ...s.clients] }));
    setResult({ ...r, mentions: r.mentions.map((x) => (x.key === m.key ? { ...x, candidates: [...x.candidates, { id: c.id, label: c.name, score: 1, why: ['новый клиент'] }], selectedId: c.id } : x)) });
  };
  const accepted = r.facts.filter((f) => f.accepted);
  const state = getData();

  const save = () => {
    const at = new Date();
    let summary: string[] = [];
    update((s) => {
      let st = s;
      if (p.newClient) st = { ...st, clients: [p.newClient, ...st.clients] };
      if (!p.newClient || accepted.length) {
        const out = applyParse(st, r, at);
        summary = out.summary;
        st = out.state;
      }
      return st;
    });
    const ids = new Set<string>();
    if (p.newClient) ids.add(p.newClient.id);
    r.mentions.forEach((m) => m.type === 'client' && m.selectedId && ids.add(m.selectedId));
    const all = getData().clients;
    const links = Array.from(ids)
      .map((id) => all.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => !!c)
      .map((c) => ({ label: clientTitle(c), href: `/client/${c.id}` }));
    const lines = [...(p.newClient ? [`Клиент добавлен: ${[p.newClient.name, p.newClient.phones[0]].filter(Boolean).join(', ')}`] : []), ...summary];
    useChat.getState().patch(msg.id, { state: 'saved', outcome: { lines: lines.length ? lines : ['Заметка сохранена в истории'], links } });
    toast('Сохранено');
  };

  return (
    <View testID="proposal-note" style={{ gap: 8 }}>
      {p.newClient ? (
        <View testID="proposal-new-client" style={{ backgroundColor: C.infoSoft, borderRadius: 10, padding: 8 }}>
          <T bold>👤 Новый клиент: {clientTitle(p.newClient)}</T>
          {p.newClient.phones[0] ? <T small sub>{p.newClient.phones[0]}</T> : null}
        </View>
      ) : null}
      {r.mentions
        .filter((m) => m.candidates.length > 1 || !m.selectedId)
        .map((m) => (
          <View key={m.key} style={{ gap: 4 }}>
            <T small sub>
              {m.type === 'client' ? 'Клиент' : 'Объект'} «{m.text}» — {m.selectedId ? 'проверьте' : 'кто это?'}
            </T>
            <Row wrap gap={6}>
              {m.candidates.map((c) => (
                <Chip key={c.id} label={c.label} active={m.selectedId === c.id} onPress={() => select(m.key, c.id)} />
              ))}
              {m.type === 'client' && !clients.some((c) => c.name.toLowerCase() === capitalize(m.text).toLowerCase()) ? (
                <Chip label={`+ Новый: ${capitalize(m.text)}`} onPress={() => createFor(m)} />
              ) : null}
            </Row>
          </View>
        ))}
      {r.facts.map((f) => {
        const d = describeFact(f, r, state, now, p.newClient);
        return (
          <Pressable
            key={f.id}
            testID={`proposal-fact-${f.kind}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: f.accepted }}
            onPress={() => toggle(f.id)}
            style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', opacity: f.accepted ? 1 : 0.5 }}
          >
            <T style={{ fontSize: 18 }}>{f.accepted ? '☑' : '☐'}</T>
            <View style={{ flex: 1 }}>
              <T>{d.title}</T>
              {d.who ? <T small sub>{d.who}</T> : f.kind !== 'note' && !resolvedId(r, f.clientKey) && !resolvedId(r, f.propertyKey) ? <T small style={{ color: C.warn }}>Не привязано к клиенту или объекту</T> : null}
            </View>
          </Pressable>
        );
      })}
      <Row wrap>
        <Btn small testID="proposal-save" title={p.newClient ? 'Сохранить клиента' : accepted.length ? 'Сохранить' : 'Сохранить как заметку'} onPress={save} />
        {!p.newClient ? <Btn small kind="ghost" testID="proposal-edit" title="Подробно" onPress={() => router.push({ pathname: '/voice', params: { text: r.transcript } })} /> : null}
        <Btn small kind="ghost" testID="proposal-cancel" title="Отмена" onPress={() => useChat.getState().patch(msg.id, { state: 'canceled' })} />
      </Row>
      <T small faint>Исходный текст сохранится в истории как есть · разбор: {r.engine === 'server' ? 'сервер' : 'на телефоне'}</T>
    </View>
  );
}

// ── Показ ────────────────────────────────────────────────────────────

function ShowingProposal({ msg, p }: { msg: ChatMessage; p: Extract<Proposal, { kind: 'showing' }> }) {
  const update = useStore((s) => s.update);
  useStore((s) => s.showings); // пересчёт пересечений при изменении плана
  const warnings = showingWarnings(getData(), p);
  const start = new Date(p.startsAt);
  const ready = !!p.clientId && !!p.propertyId;
  const save = () => {
    if (!p.clientId || !p.propertyId) return;
    let id = '';
    update((s) => {
      const r = scheduleShowing(s, { clientId: p.clientId!, propertyId: p.propertyId!, startsAt: start, durationMin: p.durationMin }, new Date());
      id = r.showing.id;
      return r.state;
    });
    const client = p.clients.find((c) => c.id === p.clientId)?.label ?? 'клиент';
    useChat.getState().patch(msg.id, {
      state: 'saved',
      outcome: {
        lines: [`Показ назначен: ${humanDay(localDate(start), localDate(new Date()))}, ${hhmm(start)} · ${client}`, 'Подтверждение клиенту готово — отправляете вы'],
        links: [{ label: 'Показ и подтверждение', href: `/showing/${id}` }],
      },
    });
    toast('Показ назначен');
  };
  return (
    <View testID="proposal-showing" style={{ gap: 8 }}>
      <T bold>
        📅 {humanDay(localDate(start), localDate(new Date()))}, {hhmm(start)} · {p.durationMin} мин
      </T>
      <T small sub>Клиент</T>
      <Row wrap gap={6}>
        {p.clients.map((c) => (
          <Chip key={c.id} label={c.label} active={p.clientId === c.id} onPress={() => setProposal(msg, { ...p, clientId: c.id })} />
        ))}
      </Row>
      <T small sub>Объект</T>
      {p.properties.length ? (
        <Row wrap gap={6}>
          {p.properties.map((x) => (
            <Chip key={x.id} testID={`proposal-property-${x.id}`} label={x.label} active={p.propertyId === x.id} onPress={() => setProposal(msg, { ...p, propertyId: x.id })} />
          ))}
        </Row>
      ) : (
        <T small style={{ color: C.warn }}>Объект не определён — назовите район или откройте экран показа.</T>
      )}
      {warnings.map((w) => (
        <T key={w} small style={{ color: C.warn }}>
          ⚠️ {w}
        </T>
      ))}
      <Row wrap>
        <Btn small testID="proposal-save" title="Назначить показ" disabled={!ready} onPress={save} />
        <Btn small kind="ghost" testID="proposal-cancel" title="Отмена" onPress={() => useChat.getState().patch(msg.id, { state: 'canceled' })} />
      </Row>
    </View>
  );
}

// ── Текст для клиента или объявления ─────────────────────────────────

function TextProposal({ p }: { p: Extract<Proposal, { kind: 'text' }> }) {
  const [text, setText] = useState(p.text);
  return (
    <View testID="proposal-text" style={{ gap: 8 }}>
      <T small sub>{p.title} · можно исправить</T>
      <TextInput
        testID="proposal-text-input"
        value={text}
        onChangeText={setText}
        multiline
        style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, minHeight: 120, color: C.text, fontSize: 15, textAlignVertical: 'top', backgroundColor: '#fff' }}
      />
      <Row wrap>
        <Btn small testID="proposal-copy" title="Копировать" onPress={() => copy(text)} />
        {p.phone ? <Btn small kind="secondary" title="WhatsApp" onPress={() => openUrl(whatsappUrl(p.phone, text))} /> : null}
        {p.telegram ? <Btn small kind="secondary" title="Telegram" onPress={() => openUrl(telegramUrl(p.telegram, text))} /> : null}
      </Row>
      <T small faint>Отправляете вы: приложение само ничего не отправляет.</T>
    </View>
  );
}
