// Повторяющиеся строки списков: задача, показ, объект, клиент.
import { router } from 'expo-router';
import { View } from 'react-native';
import type { Client, Property, Showing, Task } from '@/domain/types';
import { dueDeadline, dueText, hhmm, humanDay, localDate } from '@/domain/time';
import { formatMoney, shortMoney } from '@/domain/money';
import { districtName } from '@/domain/geo';
import { clientTitle } from '@/domain/ops';
import { propertyLabel } from '@/domain/nlp/parse';
import { useStore } from '@/store/store';
import { Btn, C, Card, Chip, DemoBadge, Row, T } from './kit';

const KIND_ICON: Record<Task['kind'], string> = { call: '📞', send: '📤', meet: '🤝', document: '📄', followup: '🔁', other: '✅' };

export function TaskRow({ task, now, onDone, onAccept, onDismiss, testID }: { task: Task; now: Date; onDone?: () => void; onAccept?: () => void; onDismiss?: () => void; testID?: string }) {
  const client = useStore((s) => s.clients.find((c) => c.id === task.clientId));
  const property = useStore((s) => s.properties.find((p) => p.id === task.propertyId));
  const dl = dueDeadline(task.due);
  const overdue = task.status === 'open' && dl && dl.getTime() < now.getTime();
  const suggested = task.status === 'suggested';
  return (
    <Card testID={testID} tone={overdue ? 'danger' : suggested ? 'violet' : undefined} onPress={client ? () => router.push(`/client/${client.id}`) : property ? () => router.push(`/property/${property.id}`) : undefined}>
      <Row style={{ alignItems: 'flex-start' }}>
        <T style={{ fontSize: 18 }}>{KIND_ICON[task.kind]}</T>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold>{task.title}</T>
          <T small sub>
            {overdue ? '⚠ Просрочено · ' : ''}
            {dueText(task.due, localDate(now))}
            {task.origin === 'agent_promise' ? ' · вы обещали' : task.origin === 'assistant_suggestion' ? ' · предложение ассистента' : ''}
          </T>
          {task.reason ? <T small faint>{task.reason}</T> : null}
          {property && !client ? <T small faint>{propertyLabel(property)}</T> : null}
        </View>
        <DemoBadge show={task.isDemo} />
      </Row>
      {suggested ? (
        <Row>
          <Btn small title="Добавить в задачи" onPress={onAccept} testID={testID ? `${testID}-accept` : undefined} />
          <Btn small kind="ghost" title="Не нужно" onPress={onDismiss} />
        </Row>
      ) : onDone ? (
        <Row>
          {task.kind === 'call' && client?.phones[0] ? <Btn small kind="secondary" icon="📞" title="Позвонить" onPress={() => import('./actions').then((a) => a.call(client.phones[0]))} /> : null}
          <Btn small kind="ghost" title="Готово" onPress={onDone} testID={testID ? `${testID}-done` : undefined} />
        </Row>
      ) : null}
    </Card>
  );
}

export function ShowingLine({ showing, now }: { showing: Showing; now: Date }) {
  const client = useStore((s) => s.clients.find((c) => c.id === showing.clientId));
  const property = useStore((s) => s.properties.find((p) => p.id === showing.propertyId));
  const today = localDate(now);
  return (
    <Card onPress={() => router.push(`/showing/${showing.id}`)}>
      <Row>
        <View style={{ width: 64 }}>
          <T bold style={{ fontSize: 18 }}>{hhmm(showing.startsAt)}</T>
          <T small sub>{humanDay(localDate(showing.startsAt), today)}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T bold>{client ? clientTitle(client) : 'Клиент'}</T>
          <T small sub numberOfLines={2}>{property ? propertyLabel(property) : ''}</T>
          {showing.meetingPoint ? <T small faint>Встреча: {showing.meetingPoint}</T> : null}
        </View>
        {showing.status === 'done' ? <Chip label={showing.outcome === 'liked' ? 'Понравилось' : showing.outcome === 'rejected' ? 'Не подошло' : showing.outcome === 'thinking' ? 'Думает' : 'Прошёл'} tone={showing.outcome === 'liked' ? 'primary' : showing.outcome === 'rejected' ? 'danger' : 'info'} /> : null}
        {showing.status === 'canceled' ? <Chip label="Отменён" /> : null}
      </Row>
    </Card>
  );
}

export function PropertyRow({ p, onPress, right, testID }: { p: Property; onPress?: () => void; right?: React.ReactNode; testID?: string }) {
  const listings = useStore((s) => s.listings.filter((l) => l.propertyId === p.id && l.status === 'active').length);
  return (
    <Card testID={testID} onPress={onPress ?? (() => router.push(`/property/${p.id}`))}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold>{[p.rooms ? `${p.rooms}-комн.` : p.propertyType, p.areaTotal ? `${p.areaTotal} м²` : '', districtName(p.districtId) || p.landmark].filter(Boolean).join(' · ')}</T>
          <T sub small numberOfLines={1}>{p.address || (p.landmark ? `ориентир: ${p.landmark}` : 'адрес не указан')}</T>
          <Row wrap gap={6}>
            <Chip label={p.dealType === 'rent' ? 'Аренда' : 'Продажа'} tone={p.dealType === 'rent' ? 'violet' : 'primary'} />
            <Chip label={p.status} tone={p.status === 'задаток' ? 'warn' : p.status === 'снят' ? 'danger' : undefined} />
            {p.locationPrecision === 'approximate' ? <Chip label="Примерное расположение" tone="warn" /> : null}
            {!p.location ? <Chip label="Нет точки на карте" tone="danger" /> : null}
            {listings ? <Chip label={`Публикаций: ${listings}`} tone="info" /> : null}
            <DemoBadge show={p.isDemo} />
          </Row>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <T bold style={{ color: C.primaryDark }}>{p.price ? shortMoney(p.price, p.currency) : 'цена —'}</T>
          {right}
        </View>
      </Row>
    </Card>
  );
}

export function ClientRow({ c, subtitle, testID }: { c: Client; subtitle?: string; testID?: string }) {
  return (
    <Card testID={testID} onPress={() => router.push(`/client/${c.id}`)}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <T bold style={{ color: C.primaryDark }}>{(clientTitle(c)[0] ?? '?').toUpperCase()}</T>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Row gap={6}>
            <T bold>{clientTitle(c)}</T>
            <DemoBadge show={c.isDemo} />
          </Row>
          {c.name && c.phones[0] ? <T small sub>{c.phones[0]}</T> : null}
          {subtitle ? <T small sub numberOfLines={2}>{subtitle}</T> : null}
          {c.nextStep ? <T small style={{ color: C.primaryDark }} numberOfLines={2}>→ {c.nextStep.text}</T> : null}
        </View>
      </Row>
    </Card>
  );
}

export function money(p?: { price?: number; currency?: Property['currency'] }) {
  return p?.price ? formatMoney(p.price, p.currency) : '—';
}
