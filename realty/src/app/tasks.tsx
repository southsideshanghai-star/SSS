// Задачи: открытые по сроку, предложения ассистента, выполненные. Ручное добавление.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { uuid } from '@/domain/id';
import { norm } from '@/domain/geo';
import { acceptSuggestion, clientTitle, completeTask, dismissSuggestion } from '@/domain/ops';
import { addDays, atLocal, dueStart, humanDay, localDate } from '@/domain/time';
import type { Due, Task } from '@/domain/types';
import { useStore } from '@/store/store';
import { Banner, Btn, Card, Chip, Empty, Field, H2, Row, Screen, T } from '@/ui/kit';
import { TaskRow } from '@/ui/rows';
import { useNow } from '@/ui/hooks';
import { toast } from '@/ui/toast';

export default function Tasks() {
  const now = useNow();
  const tasks = useStore((s) => s.tasks);
  const update = useStore((s) => s.update);
  const [adding, setAdding] = useState(false);
  const by = (a: Task, b: Task) => (dueStart(a.due)?.getTime() ?? Infinity) - (dueStart(b.due)?.getTime() ?? Infinity);
  const open = tasks.filter((t) => t.status === 'open').sort(by);
  const sugg = tasks.filter((t) => t.status === 'suggested').sort(by);
  const done = tasks.filter((t) => t.status === 'done').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')).slice(0, 15);
  return (
    <Screen testID="tasks-screen">
      <Btn icon="＋" title="Добавить задачу" onPress={() => setAdding((v) => !v)} />
      {adding ? <TaskForm onDone={() => setAdding(false)} /> : null}
      <H2>Открытые: {open.length}</H2>
      {open.length ? open.map((t) => <TaskRow key={t.id} task={t} now={now} onDone={() => update((s) => completeTask(s, t.id, new Date()))} />) : <Empty text="Открытых задач нет." />}
      {sugg.length ? <H2>Ассистент предлагает</H2> : null}
      {sugg.map((t) => (
        <TaskRow key={t.id} task={t} now={now} onAccept={() => update((s) => acceptSuggestion(s, t.id))} onDismiss={() => update((s) => dismissSuggestion(s, t.id))} />
      ))}
      {done.length ? <H2>Выполнены</H2> : null}
      {done.map((t) => (
        <Card key={t.id} style={{ opacity: 0.6 }}>
          <T>✓ {t.title}</T>
        </Card>
      ))}
    </Screen>
  );
}

function TaskForm({ onDone }: { onDone: () => void }) {
  const clients = useStore((s) => s.clients);
  const tasks = useStore((s) => s.tasks);
  const update = useStore((s) => s.update);
  const today = localDate();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('');
  const [after, setAfter] = useState(false);
  const [clientId, setClientId] = useState<string>();
  const [cq, setCq] = useState('');
  const matches = useMemo(() => (cq.length >= 2 ? clients.filter((c) => norm(c.name).includes(norm(cq))).slice(0, 5) : []), [cq, clients]);
  const dup = title.trim().length > 5 ? tasks.find((t) => t.status === 'open' && norm(t.title) === norm(title)) : undefined;
  const save = () => {
    const [h, m] = time.split(':').map(Number);
    let due: Due = { kind: 'date', date };
    if (time && Number.isFinite(h)) {
      const start = atLocal(date, h, m || 0);
      due = after ? { kind: 'window', start: start.toISOString(), end: atLocal(date, 20, 0).toISOString() } : { kind: 'exact', at: start.toISOString() };
    }
    const kind: Task['kind'] = /позвон|перезвон|звонок/i.test(title) ? 'call' : /отправ|скин|напис/i.test(title) ? 'send' : /справк|документ|договор/i.test(title) ? 'document' : 'other';
    update((s) => ({ ...s, tasks: [...s.tasks, { id: uuid(), title: title.trim(), kind, due, status: 'open', origin: 'manual', clientId, createdAt: new Date().toISOString() }] }));
    toast('Задача добавлена');
    onDone();
  };
  return (
    <Card>
      <Field value={title} onChangeText={setTitle} placeholder="Что сделать" />
      {dup ? <Banner tone="warn" text={`Такая задача уже есть: «${dup.title}».`} /> : null}
      <Row wrap gap={6}>
        {[0, 1, 2, 7].map((n) => {
          const d = addDays(today, n);
          return <Chip key={n} label={n === 7 ? 'через неделю' : humanDay(d, today)} active={date === d} onPress={() => setDate(d)} />;
        })}
      </Row>
      <Row gap={6}>
        <View style={{ flex: 1 }}>
          <Field value={time} onChangeText={setTime} placeholder="время, напр. 15:00" />
        </View>
        <Chip label={after ? 'после этого времени' : 'ровно в это время'} active={after} onPress={() => setAfter((v) => !v)} />
      </Row>
      {clientId ? (
        <Row>
          <T style={{ flex: 1 }}>👤 {clientTitle(clients.find((c) => c.id === clientId)!)}</T>
          <Btn small kind="ghost" title="Убрать" onPress={() => setClientId(undefined)} />
        </Row>
      ) : (
        <>
          <Field value={cq} onChangeText={setCq} placeholder="Клиент (необязательно)" />
          <Row wrap gap={6}>
            {matches.map((c) => (
              <Chip key={c.id} label={clientTitle(c)} onPress={() => setClientId(c.id)} />
            ))}
          </Row>
        </>
      )}
      <Btn title="Сохранить" onPress={save} disabled={!title.trim()} />
    </Card>
  );
}
