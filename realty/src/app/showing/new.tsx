// Назначение показа: клиент, объект, время, место встречи и контакт для доступа.
// Пересечения с другими показами (с запасом на дорогу) видны до сохранения.
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { norm } from '@/domain/geo';
import { propertyLabel } from '@/domain/nlp/parse';
import { clientTitle, findConflicts, quickClient, scheduleShowing, TRAVEL_BUFFER_MIN } from '@/domain/ops';
import { addDays, atLocal, hhmm, humanDay, localDate, toLocal } from '@/domain/time';
import { useStore } from '@/store/store';
import { Banner, Btn, Card, Chip, Field, H2, Row, Screen, T } from '@/ui/kit';
import { toast } from '@/ui/toast';

export default function NewShowing() {
  const params = useLocalSearchParams<{ clientId?: string; propertyId?: string }>();
  const clients = useStore((s) => s.clients);
  const properties = useStore((s) => s.properties);
  const showings = useStore((s) => s.showings);
  const update = useStore((s) => s.update);
  const today = localDate();
  const nowLocal = toLocal(new Date());
  const [clientId, setClientId] = useState(params.clientId);
  const [propertyId, setPropertyId] = useState(params.propertyId);
  const [cq, setCq] = useState('');
  const [pq, setPq] = useState('');
  const [date, setDate] = useState(nowLocal.hh >= 18 ? addDays(today, 1) : today);
  const [time, setTime] = useState(nowLocal.hh >= 18 ? '11:00' : `${String(Math.min(nowLocal.hh + 2, 20)).padStart(2, '0')}:00`);
  const [duration, setDuration] = useState(40);
  const property = properties.find((p) => p.id === propertyId);
  const [meeting, setMeeting] = useState(property?.landmark ? `у подъезда, ${property.landmark}` : '');
  const [access, setAccess] = useState(property?.accessContact ?? '');
  const client = clients.find((c) => c.id === clientId);

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{1,2}:\d{2}$/.test(time);
  const start = valid ? atLocal(date, Number(time.split(':')[0]), Number(time.split(':')[1])) : null;
  const end = start ? new Date(start.getTime() + duration * 60_000) : null;
  const conflicts = start && end ? findConflicts(showings, start, end) : [];

  const clientList = useMemo(() => {
    const q = norm(cq);
    return clients.filter((c) => !q || norm(c.name).includes(q) || c.phones.some((p) => p.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '—'))).slice(0, q ? 8 : 5);
  }, [clients, cq]);
  const propertyList = useMemo(() => {
    const q = norm(pq);
    return properties.filter((p) => p.status === 'в работе' || p.status === 'задаток').filter((p) => !q || norm(`${propertyLabel(p)} ${p.address ?? ''} ${p.landmark ?? ''}`).includes(q)).slice(0, q ? 8 : 5);
  }, [properties, pq]);

  const save = () => {
    if (!clientId || !propertyId || !start) return;
    let id = '';
    update((s) => {
      const r = scheduleShowing(s, { clientId, propertyId, startsAt: start, durationMin: duration, meetingPoint: meeting.trim() || undefined, accessContact: access.trim() || undefined }, new Date());
      id = r.showing.id;
      return r.state;
    });
    toast('Показ назначен');
    router.replace(`/showing/${id}`);
  };

  return (
    <Screen testID="showing-new">
      <H2>Клиент</H2>
      {client ? (
        <Card>
          <Row>
            <T bold style={{ flex: 1 }}>{clientTitle(client)}</T>
            <Btn small kind="ghost" title="Другой" onPress={() => setClientId(undefined)} />
          </Row>
        </Card>
      ) : (
        <>
          <Field value={cq} onChangeText={setCq} placeholder="Имя или телефон" testID="showing-client-search" />
          <Row wrap gap={6}>
            {clientList.map((c) => (
              <Chip key={c.id} label={clientTitle(c)} onPress={() => setClientId(c.id)} testID={`pick-client-${c.id}`} />
            ))}
            {cq.trim() && !clientList.length ? (
              <Btn
                small
                kind="secondary"
                title={`Добавить «${cq.trim()}»`}
                onPress={() => {
                  const c = quickClient(cq, new Date());
                  update((s) => ({ ...s, clients: [c, ...s.clients] }));
                  setClientId(c.id);
                }}
              />
            ) : null}
          </Row>
        </>
      )}

      <H2>Объект</H2>
      {property ? (
        <Card>
          <Row>
            <T bold style={{ flex: 1 }}>{propertyLabel(property)}</T>
            <Btn small kind="ghost" title="Другой" onPress={() => setPropertyId(undefined)} />
          </Row>
          <T small sub>{property.address || property.landmark || ''}</T>
        </Card>
      ) : (
        <>
          <Field value={pq} onChangeText={setPq} placeholder="Район, адрес, комнаты" />
          <View style={{ gap: 6 }}>
            {propertyList.map((p) => (
              <Chip
                key={p.id}
                label={propertyLabel(p)}
                testID={`pick-property-${p.id}`}
                onPress={() => {
                  setPropertyId(p.id);
                  if (!meeting && p.landmark) setMeeting(`у подъезда, ${p.landmark}`);
                  if (!access && p.accessContact) setAccess(p.accessContact);
                }}
              />
            ))}
          </View>
        </>
      )}

      <H2>Когда</H2>
      <Row wrap gap={6}>
        {[0, 1, 2, 3].map((n) => {
          const d = addDays(today, n);
          return <Chip key={n} label={humanDay(d, today)} active={date === d} onPress={() => setDate(d)} />;
        })}
      </Row>
      <Row gap={6}>
        <View style={{ flex: 1 }}>
          <Field label="Дата" value={date} onChangeText={setDate} placeholder="ГГГГ-ММ-ДД" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Время (Бишкек)" value={time} onChangeText={setTime} placeholder="15:00" testID="showing-time" />
        </View>
      </Row>
      <Row wrap gap={6}>
        {['10:00', '12:00', '15:00', '17:00', '19:00'].map((t) => (
          <Chip key={t} label={t} active={time === t} onPress={() => setTime(t)} />
        ))}
      </Row>
      <Row wrap gap={6}>
        {[30, 40, 60].map((d) => (
          <Chip key={d} label={`${d} мин`} active={duration === d} onPress={() => setDuration(d)} />
        ))}
      </Row>
      {conflicts.map((c) => {
        const cc = clients.find((x) => x.id === c.showing.clientId);
        return (
          <Banner
            key={c.showing.id}
            tone={c.kind === 'overlap' ? 'danger' : 'warn'}
            text={
              c.kind === 'overlap'
                ? `Пересекается с показом ${cc ? clientTitle(cc) : ''} в ${hhmm(c.showing.startsAt)} (${c.minutes} мин).`
                : `Между этим и показом ${cc ? clientTitle(cc) : ''} в ${hhmm(c.showing.startsAt)} всего ${c.minutes} мин — на дорогу может не хватить (нужно ~${TRAVEL_BUFFER_MIN}).`
            }
          />
        );
      })}

      <Field label="Место встречи" value={meeting} onChangeText={setMeeting} placeholder="у подъезда, у магазина…" />
      <Field label="Кто откроет / контакт для доступа" value={access} onChangeText={setAccess} />
      <Btn title={conflicts.some((c) => c.kind === 'overlap') ? 'Назначить, несмотря на пересечение' : 'Назначить показ'} kind={conflicts.some((c) => c.kind === 'overlap') ? 'warn' : 'primary'} onPress={save} disabled={!clientId || !propertyId || !valid} testID="showing-save" />
      <T small faint>После сохранения подготовлю короткое сообщение-подтверждение. Отправляете его вы.</T>
    </Screen>
  );
}
