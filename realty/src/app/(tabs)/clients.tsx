// «Клиенты»: поиск и быстрое добавление — достаточно имени или номера телефона.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { quickClient, clientTitle, phoneDigits, requestText } from '@/domain/ops';
import { norm } from '@/domain/geo';
import { useStore } from '@/store/store';
import { Btn, Card, Chip, Empty, Field, H2, Row, Screen, T } from '@/ui/kit';
import { ClientRow } from '@/ui/rows';
import { toast } from '@/ui/toast';

type F = 'all' | 'buy' | 'sell' | 'rent';

export default function Clients() {
  const clients = useStore((s) => s.clients);
  const requests = useStore((s) => s.requests);
  const update = useStore((s) => s.update);
  const [q, setQ] = useState('');
  const [add, setAdd] = useState('');
  const [f, setF] = useState<F>('all');

  const list = useMemo(() => {
    const nq = norm(q);
    const dq = phoneDigits(q);
    return clients
      .filter((c) => {
        if (nq) {
          const hit = norm(c.name).includes(nq) || (dq.length >= 3 && c.phones.some((p) => phoneDigits(p).includes(dq))) || norm(c.notes ?? '').includes(nq);
          if (!hit) return false;
        }
        if (f === 'all') return true;
        const kinds = requests.filter((r) => r.clientId === c.id && r.status === 'active').map((r) => r.kind);
        if (f === 'rent') return kinds.includes('rent') || kinds.includes('rent_out');
        return kinds.includes(f);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [clients, requests, q, f]);

  const submit = () => {
    const v = add.trim();
    if (!v) return;
    const digits = phoneDigits(v);
    const dup = clients.find((c) => (digits.length >= 9 && c.phones.some((p) => phoneDigits(p).endsWith(digits.slice(-9)))) || (!digits && norm(c.name) === norm(v)));
    if (dup) {
      toast(`Такой клиент уже есть: ${clientTitle(dup)}`);
      router.push(`/client/${dup.id}`);
      return;
    }
    const c = quickClient(v, new Date());
    update((s) => ({ ...s, clients: [c, ...s.clients] }));
    setAdd('');
    toast('Клиент добавлен — остальное можно дополнить позже');
    router.push(`/client/${c.id}`);
  };

  return (
    <Screen testID="clients-screen" bottomInset={90}>
      <Card>
        <T bold>Быстро добавить клиента</T>
        <Row>
          <Field testID="quick-client" value={add} onChangeText={setAdd} placeholder="Имя или номер телефона" onSubmitEditing={submit} returnKeyType="done" style={{ flex: 1 }} />
        </Row>
        <Btn testID="quick-client-add" title="Добавить" onPress={submit} disabled={!add.trim()} />
      </Card>
      <Field testID="clients-search" value={q} onChangeText={setQ} placeholder="Поиск: имя, телефон, заметка" />
      <Row wrap>
        {(
          [
            ['all', 'Все'],
            ['buy', 'Покупают'],
            ['sell', 'Продают'],
            ['rent', 'Аренда'],
          ] as [F, string][]
        ).map(([v, l]) => (
          <Chip key={v} label={l} active={f === v} onPress={() => setF(v)} />
        ))}
      </Row>
      <H2>Клиенты: {list.length}</H2>
      {list.length ? (
        list.map((c) => (
          <ClientRow
            key={c.id}
            c={c}
            testID={`client-row-${c.id}`}
            subtitle={requests
              .filter((r) => r.clientId === c.id && r.status === 'active')
              .map(requestText)
              .join('\n')}
          />
        ))
      ) : (
        <Empty text={q ? 'Никого не нашёл. Добавьте клиента выше.' : 'Клиентов пока нет.'} />
      )}
    </Screen>
  );
}
