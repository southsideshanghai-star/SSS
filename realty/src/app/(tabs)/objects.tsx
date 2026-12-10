// «Объекты»: список с фильтрами. Добавление — с карты (долгое нажатие) или кнопкой.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { districtName, norm } from '@/domain/geo';
import type { DealType, PropertyStatus } from '@/domain/types';
import { useStore } from '@/store/store';
import { Btn, Chip, Empty, Field, H2, Row, Screen } from '@/ui/kit';
import { PropertyRow } from '@/ui/rows';

const STATUSES: PropertyStatus[] = ['в работе', 'задаток', 'черновик', 'продан', 'сдан', 'снят'];

export default function Objects() {
  const properties = useStore((s) => s.properties);
  const [q, setQ] = useState('');
  const [deal, setDeal] = useState<DealType | 'all'>('all');
  const [status, setStatus] = useState<PropertyStatus | 'all'>('all');
  const list = useMemo(() => {
    const nq = norm(q);
    return properties
      .filter((p) => (deal === 'all' || p.dealType === deal) && (status === 'all' || p.status === status))
      .filter((p) => !nq || norm([p.address, p.landmark, districtName(p.districtId), p.microdistrict, p.series, p.agentComment].filter(Boolean).join(' ')).includes(nq))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [properties, q, deal, status]);
  return (
    <Screen testID="objects-screen" bottomInset={90}>
      <Row>
        <Btn testID="add-property" icon="＋" title="Добавить объект" onPress={() => router.push('/property/edit')} style={{ flex: 1 }} />
        <Btn kind="secondary" icon="🗺️" title="На карте" onPress={() => router.navigate('/map')} />
      </Row>
      <Field value={q} onChangeText={setQ} placeholder="Поиск: адрес, ориентир, район, серия" />
      <Row wrap>
        <Chip label="Все" active={deal === 'all'} onPress={() => setDeal('all')} />
        <Chip label="Продажа" active={deal === 'sale'} onPress={() => setDeal('sale')} />
        <Chip label="Аренда" active={deal === 'rent'} onPress={() => setDeal('rent')} />
      </Row>
      <Row wrap>
        <Chip label="Любой статус" active={status === 'all'} onPress={() => setStatus('all')} />
        {STATUSES.map((s) => (
          <Chip key={s} label={s} active={status === s} onPress={() => setStatus(s)} />
        ))}
      </Row>
      <H2>Объекты: {list.length}</H2>
      {list.length ? list.map((p) => <PropertyRow key={p.id} p={p} testID={`property-row-${p.id}`} />) : <Empty text="Ничего не найдено." />}
    </Screen>
  );
}
