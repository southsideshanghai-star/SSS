// «Ассистент» — главный экран. Агент пишет или говорит обычными словами; ассистент отвечает
// по его базе и готовит действия. Всё, что меняет данные или уходит клиенту, ждёт нажатия агента.
// С подключённым сервером заметки разбирает Claude (parse-note), а вопросы ищутся и на сервере
// с учётом прав доступа.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { greeting, sourceHref, understand, type AssistantReply } from '@/domain/assistant';
import { parseOnServer } from '@/services/parse';
import { callFunction, isServerConfigured, useServerSession } from '@/services/server';
import { useSpeech } from '@/services/speech';
import { getData, useStore } from '@/store/store';
import { chatId, useChat, type ChatMessage } from '@/store/chat';
import { ProposalCard } from '@/components/assistant/ProposalCard';
import { C, Chip, Row, T } from '@/ui/kit';
import { useNow } from '@/ui/hooks';

export default function AssistantScreen() {
  const insets = useSafeAreaInsets();
  const now = useNow();
  const messages = useChat((s) => s.messages);
  // приветствие пересчитывается при изменении плана
  useStore((s) => s.tasks);
  useStore((s) => s.showings);
  useStore((s) => s.clients);
  useStore((s) => s.settings);
  const session = useServerSession();
  const speech = useSpeech();
  const [text, setText] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const g = greeting(getData(), now);

  const send = async (raw = text) => {
    const input = raw.trim();
    if (!input) return;
    if (speech.listening) speech.stop();
    setText('');
    const { add, patch } = useChat.getState();
    const at = new Date();
    const s = getData();
    const r = understand(input, s, at);
    const id = chatId();
    add({ id: chatId(), role: 'agent', text: input });
    add({ id, role: 'assistant', text: r.text, reply: r, state: r.proposal ? 'open' : undefined });
    // сервер: разбор заметки Claude и поиск по синхронизированной базе с учётом прав доступа
    if (r.proposal?.kind === 'note' && !r.proposal.newClient && isServerConfigured()) {
      patch(id, { refining: true });
      const server = await parseOnServer(input, s, at);
      const cur = useChat.getState().messages.find((m) => m.id === id);
      if (server && cur?.state === 'open' && cur.reply) patch(id, { refining: false, reply: { ...cur.reply, proposal: { kind: 'note', result: server } } });
      else patch(id, { refining: false });
    }
    if (r.intent === 'question' && session) {
      patch(id, { remote: 'loading' });
      callFunction<{ summary: string; hits: NonNullable<Exclude<ChatMessage['remote'], string>>['hits'] }>('search', { query: input })
        .then((rm) => patch(id, { remote: rm }))
        .catch(() => patch(id, { remote: 'error' }));
    }
  };

  // «Новый клиент …» — заготовка: подставляется в поле, агент дописывает
  const chip = (sg: string) => (sg.endsWith('…') ? setText(sg.replace(/\s*…$/, ' ')) : send(sg));

  const mic = () => {
    if (speech.listening) return speech.stop();
    speech.start((t) => setText((prev) => (prev ? `${prev} ${t}` : t)));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.line, flexDirection: 'row', alignItems: 'center' }}>
        <T bold style={{ fontSize: 20, flex: 1 }}>
          Ассистент
        </T>
        {messages.length ? (
          <Pressable testID="assistant-clear" accessibilityRole="button" accessibilityLabel="Очистить разговор" onPress={() => useChat.getState().clear()} style={{ padding: 6 }}>
            <T small sub>
              Очистить
            </T>
          </Pressable>
        ) : null}
        <Pressable testID="assistant-settings" accessibilityRole="button" accessibilityLabel="Настройки" onPress={() => router.push('/settings')} style={{ padding: 6 }}>
          <T style={{ fontSize: 20 }}>⚙️</T>
        </Pressable>
      </View>

      <ScrollView
        ref={scroll}
        testID="assistant-screen"
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        <View testID="assistant-greeting" style={{ gap: 6 }}>
          <T bold style={{ fontSize: 22 }}>
            {g.title}
          </T>
          <T sub>{g.text}</T>
          <Row wrap gap={6}>
            {g.suggestions.map((sg) => (
              <Chip key={sg} label={sg} onPress={() => chip(sg)} />
            ))}
          </Row>
        </View>
        {messages.map((m) => (m.role === 'agent' ? <AgentBubble key={m.id} text={m.text} /> : <AssistantBubble key={m.id} msg={m} onSuggest={chip} />))}
      </ScrollView>

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line }}>
        <TextInput
          testID="assistant-input"
          value={text}
          onChangeText={setText}
          placeholder={speech.listening ? speech.interim || 'Говорите…' : 'Напишите или продиктуйте'}
          placeholderTextColor={C.faint}
          multiline
          numberOfLines={1}
          onKeyPress={(e) => {
            const ne = e.nativeEvent as { key: string; shiftKey?: boolean };
            if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          style={{ flex: 1, maxHeight: 120, minHeight: 44, borderWidth: 1, borderColor: C.line, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, color: C.text, backgroundColor: C.bg }}
        />
        {speech.supported !== 'none' ? (
          <Pressable
            testID="assistant-mic"
            accessibilityRole="button"
            accessibilityLabel={speech.listening ? 'Остановить запись' : 'Продиктовать'}
            onPress={mic}
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: speech.listening ? C.danger : C.primarySoft }}
          >
            <T style={{ fontSize: 20 }}>{speech.listening ? '■' : '🎙'}</T>
          </Pressable>
        ) : null}
        <Pressable
          testID="assistant-send"
          accessibilityRole="button"
          accessibilityLabel="Отправить"
          onPress={() => send()}
          disabled={!text.trim()}
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: text.trim() ? C.primary : C.line }}
        >
          <T bold style={{ color: '#fff', fontSize: 18 }}>
            ↑
          </T>
        </Pressable>
      </View>
      {speech.error ? (
        <T small style={{ color: C.warn, paddingHorizontal: 12, paddingBottom: 6, backgroundColor: '#fff' }}>
          {speech.error}
        </T>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function AgentBubble({ text }: { text: string }) {
  return (
    <View testID="assistant-question" style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: C.primary, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 12, paddingVertical: 8 }}>
      <T style={{ color: '#fff' }} selectable>
        {text}
      </T>
    </View>
  );
}

function AssistantBubble({ msg, onSuggest }: { msg: ChatMessage; onSuggest: (s: string) => void }) {
  const r = msg.reply as AssistantReply;
  return (
    <View testID="assistant-reply" style={{ alignSelf: 'stretch', backgroundColor: '#fff', borderRadius: 16, borderBottomLeftRadius: 4, padding: 12, gap: 8, borderWidth: 1, borderColor: C.line }}>
      <T selectable testID="assistant-reply-text">
        {msg.text}
      </T>
      {r.items.length ? (
        <View style={{ gap: 6 }}>
          {r.items.map((it, i) => (
            <Pressable
              key={i}
              testID="assistant-item"
              disabled={!it.href}
              onPress={() => it.href && router.push(it.href as never)}
              style={({ pressed }) => ({
                borderLeftWidth: 3,
                borderLeftColor: it.tone === 'danger' ? C.danger : it.tone === 'warn' ? C.warn : C.primary,
                backgroundColor: pressed ? C.primarySoft : C.bg,
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 6,
              })}
            >
              <T bold={!!it.tone} style={it.tone === 'danger' ? { color: C.danger } : undefined}>
                {it.title}
              </T>
              {it.sub ? <T small sub>{it.sub}</T> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {msg.refining ? <T small faint>Уточняю разбор на сервере…</T> : null}
      <ProposalCard msg={msg} />
      {msg.remote === 'loading' ? <T small faint>Ищу в данных на сервере…</T> : null}
      {msg.remote === 'error' ? <T small faint>Сервер поиска недоступен — ответ по данным телефона.</T> : null}
      {msg.remote && typeof msg.remote === 'object' ? (
        <View style={{ gap: 4, backgroundColor: C.infoSoft, borderRadius: 10, padding: 8 }}>
          <T small bold>
            На сервере (с учётом прав доступа):
          </T>
          <T small>{msg.remote.summary}</T>
          {msg.remote.hits.slice(0, 4).map((h, i) => {
            const href = sourceHref(h.source);
            return (
              <Pressable key={i} disabled={!href} onPress={() => href && router.push(href as never)}>
                <T small style={{ color: C.info }}>
                  {h.title} →
                </T>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {r.links.length && msg.state !== 'saved' ? (
        <Row wrap gap={6}>
          {r.links.map((l) => (
            <Chip key={l.href} label={`${l.label} →`} onPress={() => router.push(l.href as never)} />
          ))}
        </Row>
      ) : null}
      {r.suggestions.length && msg.state !== 'saved' ? (
        <Row wrap gap={6}>
          {r.suggestions.map((sg) => (
            <Chip key={sg} label={sg} tone="info" onPress={() => onSuggest(sg)} />
          ))}
        </Row>
      ) : null}
    </View>
  );
}
