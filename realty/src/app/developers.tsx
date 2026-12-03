// Справочник застройщиков: застройщик ↔ ЖК ↔ объекты. Поиск по названию ЖК,
// застройщику и району. У каждого факта — источник и дата обновления.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { districtName, norm } from '@/domain/geo';
import { useStore } from '@/store/store';
import { Btn, Card, DemoBadge, Empty, Field, Row, Screen, T } from '@/ui/kit';
import { uuid } from '@/domain/id';
import { toast } from '@/ui/toast';

export default function Developers() {
  const developers = useStore((s) => s.developers);
  const complexes = useStore((s) => s.complexes);
  const properties = useStore((s) => s.properties);
  const update = useStore((s) => s.update);
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const list = useMemo(() => {
    const nq = norm(q);
    return developers.filter((d) => {
      if (!nq) return true;
      const cx = complexes.filter((c) => c.developerId === d.id);
      return norm(d.name).includes(nq) || cx.some((c) => norm(c.name).includes(nq) || norm(districtName(c.districtId)).includes(nq) || norm(c.address ?? '').includes(nq));
    });
  }, [developers, complexes, q]);
  return (
    <Screen testID="developers-screen">
      <Field value={q} onChangeText={setQ} placeholder="ЖК, застройщик или район" testID="developers-search" />
      {list.length ? null : <Empty text="Ничего не найдено." />}
      {list.map((d) => {
        const cx = complexes.filter((c) => c.developerId === d.id);
        return (
          <Card key={d.id} onPress={() => router.push(`/developer/${d.id}`)}>
            <Row gap={6}>
              <T bold style={{ flex: 1 }}>{d.name}</T>
              <DemoBadge show={d.isDemo} />
            </Row>
            {cx.map((c) => (
              <T key={c.id} small>
                🏢 ЖК «{c.name}» · {districtName(c.districtId)} · объектов в базе: {properties.filter((p) => p.complexId === c.id).length}
              </T>
            ))}
            {cx.length ? null : <T small faint>ЖК не добавлены</T>}
          </Card>
        );
      })}
      <Card>
        <T bold>Добавить застройщика</T>
        <Field value={newName} onChangeText={setNewName} placeholder="Название" />
        <Btn
          small
          title="Добавить"
          disabled={!newName.trim()}
          onPress={() => {
            const id = uuid();
            update((s) => ({ ...s, developers: [...s.developers, { id, name: newName.trim(), phones: [], notes: [] }] }));
            setNewName('');
            toast('Застройщик добавлен');
            router.push(`/developer/${id}`);
          }}
        />
      </Card>
    </Screen>
  );
}
