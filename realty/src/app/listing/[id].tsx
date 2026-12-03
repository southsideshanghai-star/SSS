// Публикация на площадке: история замеров по дням. «Нет замера», «снято» и настоящий
// ноль показываются по-разному; первый замер — начальное значение, не прирост.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { METRIC_KEYS, PLATFORM_INFO, listingDays, type DayCell, type Metrics } from '@/domain/listings';
import { propertyLabel } from '@/domain/nlp/parse';
import { uuid } from '@/domain/id';
import { formatDateRu, localDate } from '@/domain/time';
import { useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Empty, Field, H2, Row, Screen, Segmented, T } from '@/ui/kit';
import { openUrl } from '@/ui/actions';
import { toast } from '@/ui/toast';

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const l = useStore((s) => s.listings.find((x) => x.id === id));
  const snapshots = useStore((s) => s.snapshots);
  const property = useStore((s) => s.properties.find((p) => p.id === l?.propertyId));
  const update = useStore((s) => s.update);
  const [adding, setAdding] = useState(false);
  if (!l) return <Empty text="Публикация не найдена." />;
  const info = PLATFORM_INFO[l.platform];
  const today = localDate();
  const days = listingDays(l, snapshots, today).slice(-30).reverse();
  const keys = METRIC_KEYS.filter((k) => info.metrics[k]);

  return (
    <Screen testID="listing-screen">
      <Stack.Screen options={{ title: info.title }} />
      <Card>
        <T bold>{l.title || (property ? propertyLabel(property) : info.title)}</T>
        {property ? <T small sub>{propertyLabel(property)}</T> : null}
        <Row wrap gap={6}>
          <Chip label={l.status === 'active' ? 'активно' : l.status === 'removed' ? 'снято' : 'пауза'} tone={l.status === 'active' ? 'primary' : 'danger'} />
          {l.publishedAt ? <Chip label={`опубликовано ${formatDateRu(l.publishedAt)}`} /> : null}
          {l.externalId ? <Chip label={`№ ${l.externalId}`} /> : null}
          {l.isDemo ? <Chip label="демо" tone="demo" /> : null}
        </Row>
        <Row wrap>
          {l.url ? <Btn small kind="secondary" title="Открыть объявление" onPress={() => openUrl(l.url!)} /> : null}
          {property ? <Btn small kind="ghost" title="Объект" onPress={() => router.push(`/property/${property.id}`)} /> : null}
          <Btn
            small
            kind="ghost"
            title={l.status === 'active' ? 'Отметить снятым' : 'Снова активно'}
            onPress={() => update((s) => ({ ...s, listings: s.listings.map((x) => (x.id === l.id ? { ...x, status: x.status === 'active' ? 'removed' : 'active' } : x)) }))}
          />
        </Row>
      </Card>
      {info.note ? <Banner text={info.note} /> : null}

      <Row>
        <Btn small title="＋ Замер вручную" onPress={() => setAdding((v) => !v)} />
        <Btn small kind="secondary" title="Импорт таблицы или скриншота" onPress={() => router.push(`/import?listingId=${l.id}`)} />
      </Row>
      {adding ? <ManualSnapshot listingId={l.id} keys={keys} labels={info.metrics} onDone={() => setAdding(false)} /> : null}

      <H2>История по дням</H2>
      <T small faint>Счётчик {l.counterMode === 'cumulative' ? 'накопительный: прирост = разница между соседними замерами' : 'дневной'}. Последний замер за день считается итоговым.</T>
      {days.length ? (
        <Card testID="listing-days">
          <Row style={{ borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 4 }}>
            <T small bold style={{ width: 86 }}>Дата</T>
            {keys.map((k) => (
              <T key={k} small bold style={{ flex: 1 }}>
                {info.metrics[k]}
              </T>
            ))}
          </Row>
          {days.map((d) => (
            <DayRow key={d.date} d={d} keys={keys} />
          ))}
        </Card>
      ) : (
        <Empty text="Замеров ещё нет." />
      )}
      <T small faint>«+N» — прирост к предыдущему замеру; «за 2 дн.» — прирост накопился за пропущенный день; «сброс» — счётчик площадки уменьшился (например, объявление перевыложено).</T>
    </Screen>
  );
}

function DayRow({ d, keys }: { d: DayCell; keys: (keyof Metrics)[] }) {
  const date = <T small style={{ width: 86 }}>{formatDateRu(d.date).replace(/ \d{4}$/, '')}</T>;
  if (d.kind === 'missing')
    return (
      <Row style={{ paddingVertical: 5 }}>
        {date}
        <T small style={{ flex: 1, color: C.warn }}>нет замера</T>
      </Row>
    );
  if (d.kind === 'removed')
    return (
      <Row style={{ paddingVertical: 5 }}>
        {date}
        <T small style={{ flex: 1, color: C.danger }}>объявление снято</T>
      </Row>
    );
  return (
    <Row style={{ paddingVertical: 5 }}>
      {date}
      {keys.map((k) => {
        const v = d.value[k];
        const delta = d.kind === 'ok' ? d.delta[k] : undefined;
        const reset = d.kind === 'ok' && d.reset.includes(k);
        return (
          <View key={k} style={{ flex: 1 }}>
            <T small>{v ?? '—'}</T>
            <T small style={{ color: d.kind === 'baseline' ? C.info : delta === 0 ? C.sub : C.primaryDark }}>
              {d.kind === 'baseline' ? 'начало' : reset ? 'сброс' : delta == null ? '' : delta === 0 ? '0' : `+${delta}`}
              {d.kind === 'ok' && d.spanDays > 1 && delta != null ? ` за ${d.spanDays} дн.` : ''}
            </T>
          </View>
        );
      })}
    </Row>
  );
}

function ManualSnapshot({ listingId, keys, labels, onDone }: { listingId: string; keys: (keyof Metrics)[]; labels: Partial<Record<keyof Metrics, string>>; onDone: () => void }) {
  const update = useStore((s) => s.update);
  const [date, setDate] = useState(localDate());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<'ok' | 'removed'>('ok');
  return (
    <Card>
      <Field label="Дата замера" value={date} onChangeText={setDate} />
      <Segmented value={status} onChange={setStatus} options={[{ value: 'ok', label: 'Активно' }, { value: 'removed', label: 'Снято' }]} />
      {status === 'ok'
        ? keys.map((k) => <Field key={k} label={`${labels[k]} (всего на площадке)`} keyboardType="numeric" value={vals[k] ?? ''} onChangeText={(t) => setVals({ ...vals, [k]: t })} />)
        : null}
      <T small faint>Пустое поле — «не знаю», а не ноль. Ноль вводите явно.</T>
      <Btn
        title="Сохранить замер"
        onPress={() => {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast('Дата в формате ГГГГ-ММ-ДД');
          const n = (k: string) => (vals[k]?.trim() ? Number(vals[k].replace(/\s/g, '')) : undefined);
          update((s) => ({
            ...s,
            snapshots: [
              ...s.snapshots,
              { id: uuid(), listingId, date, takenAt: new Date().toISOString(), source: 'manual', status, views: n('views'), favorites: n('favorites'), contacts: n('contacts'), messages: n('messages'), confirmedAt: new Date().toISOString() },
            ],
          }));
          toast('Замер сохранён');
          onDone();
        }}
      />
    </Card>
  );
}
