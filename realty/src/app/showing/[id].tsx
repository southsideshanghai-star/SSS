// Показ: подтверждение клиенту (отправку подтверждает агент), перенос, итог показа,
// причина голосом, повторный просмотр или другой объект.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { routeLinks } from '@/domain/geo';
import { telegramUrl, whatsappUrl } from '@/domain/messages';
import { propertyLabel } from '@/domain/nlp/parse';
import { clientTitle, findConflicts, setShowingOutcome, showingConfirmationText } from '@/domain/ops';
import { atLocal, hhmm, humanDay, humanDateTime, localDate } from '@/domain/time';
import type { ShowingOutcome } from '@/domain/types';
import { useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Empty, Field, H2, KV, Row, Screen, T } from '@/ui/kit';
import { copy, openUrl, confirmAsync } from '@/ui/actions';
import { toast } from '@/ui/toast';
import { useNow } from '@/ui/hooks';

export default function ShowingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sh = useStore((s) => s.showings.find((x) => x.id === id));
  const showings = useStore((s) => s.showings);
  const client = useStore((s) => s.clients.find((c) => c.id === sh?.clientId));
  const property = useStore((s) => s.properties.find((p) => p.id === sh?.propertyId));
  const update = useStore((s) => s.update);
  const [text, setText] = useState(() => (sh ? showingConfirmationText(sh, client, property, new Date()) : ''));
  const [reason, setReason] = useState('');
  const [resched, setResched] = useState(false);
  const [newDate, setNewDate] = useState(sh ? localDate(sh.startsAt) : '');
  const [newTime, setNewTime] = useState(sh ? hhmm(sh.startsAt) : '');
  const now = useNow();
  if (!sh) return <Empty text="Показ не найден." />;
  const today = localDate();
  const past = new Date(sh.endsAt).getTime() < now.getTime();
  const conflicts = sh.status === 'planned' ? findConflicts(showings, new Date(sh.startsAt), new Date(sh.endsAt), sh.id) : [];
  const phone = client?.whatsapp || client?.phones[0];

  const outcome = (o: ShowingOutcome) => {
    update((s) => setShowingOutcome(s, sh.id, o, reason.trim() || undefined, new Date()));
    toast(o === 'thinking' ? 'Отмечено. «Думает» — не обещание: предложил дату, когда напомнить о себе.' : 'Итог показа сохранён');
  };
  const markSent = () => {
    update((s) => ({ ...s, showings: s.showings.map((x) => (x.id === sh.id ? { ...x, confirmationSentAt: new Date().toISOString() } : x)) }));
    toast('Отмечено как отправленное');
  };

  return (
    <Screen testID="showing-screen">
      <Card tone={sh.status === 'planned' ? 'primary' : undefined}>
        <T bold style={{ fontSize: 20 }}>
          {humanDay(localDate(sh.startsAt), today)}, {hhmm(sh.startsAt)}–{hhmm(sh.endsAt)}
        </T>
        <Row wrap gap={6}>
          <Chip label={sh.status === 'planned' ? 'запланирован' : sh.status === 'done' ? 'прошёл' : 'отменён'} tone={sh.status === 'planned' ? 'primary' : undefined} />
          {sh.outcome ? <Chip label={sh.outcome === 'liked' ? 'Понравилось' : sh.outcome === 'rejected' ? 'Не подошло' : 'Думает'} tone={sh.outcome === 'liked' ? 'primary' : sh.outcome === 'rejected' ? 'danger' : 'info'} /> : null}
          {sh.confirmationSentAt ? <Chip label="подтверждение отправлено" tone="info" /> : null}
        </Row>
        <KV k="Клиент" v={client ? clientTitle(client) : undefined} />
        <KV k="Объект" v={property ? propertyLabel(property) : undefined} />
        <KV k="Адрес" v={property?.address || property?.landmark} />
        <KV k="Встреча" v={sh.meetingPoint} />
        <KV k="Доступ" v={sh.accessContact} />
        {sh.outcomeReason ? <KV k="Причина" v={sh.outcomeReason} /> : null}
        <Row wrap>
          {client ? <Btn small kind="ghost" title="Клиент" onPress={() => router.push(`/client/${client.id}`)} /> : null}
          {property ? <Btn small kind="ghost" title="Объект" onPress={() => router.push(`/property/${property.id}`)} /> : null}
          {property?.location ? <Btn small kind="ghost" icon="🧭" title="Маршрут" onPress={() => openUrl(routeLinks(property.location!)[0].url)} /> : null}
        </Row>
      </Card>
      {conflicts.map((c) => (
        <Banner key={c.showing.id} tone={c.kind === 'overlap' ? 'danger' : 'warn'} text={c.kind === 'overlap' ? `Пересекается с другим показом в ${hhmm(c.showing.startsAt)}.` : `До/после другого показа в ${hhmm(c.showing.startsAt)} всего ${c.minutes} мин.`} />
      ))}

      {sh.status === 'planned' && !past ? (
        <>
          <H2>Подтверждение клиенту</H2>
          <Field value={text} onChangeText={setText} multiline testID="confirmation-text" />
          <Row wrap>
            <Btn small icon="💬" title="WhatsApp" onPress={() => openUrl(whatsappUrl(phone, text))} />
            {client?.telegram ? <Btn small kind="secondary" icon="✈️" title="Telegram" onPress={() => openUrl(telegramUrl(client.telegram, text))} /> : null}
            <Btn small kind="secondary" icon="📋" title="Копировать" onPress={() => copy(text, 'Текст')} testID="copy-confirmation" />
          </Row>
          <T small faint>Приложение само ничего не отправляет. Когда отправите — отметьте.</T>
          <Btn small kind={sh.confirmationSentAt ? 'ghost' : 'secondary'} title={sh.confirmationSentAt ? `Отправлено ${humanDateTime(sh.confirmationSentAt, today)}` : 'Я отправил(а) подтверждение'} onPress={markSent} testID="mark-sent" />
        </>
      ) : null}

      {sh.status !== 'canceled' ? (
        <>
          <H2>{sh.outcome ? 'Итог показа' : past ? 'Чем закончился показ?' : 'После показа'}</H2>
          <Card>
            <Field value={reason} onChangeText={setReason} placeholder="Причина или комментарий (необязательно)" />
            <Row wrap>
              <Btn small icon="👍" title="Понравилось" onPress={() => outcome('liked')} testID="outcome-liked" />
              <Btn small kind="secondary" icon="👎" title="Не подошло" onPress={() => outcome('rejected')} testID="outcome-rejected" />
              <Btn small kind="secondary" icon="🤔" title="Думает" onPress={() => outcome('thinking')} testID="outcome-thinking" />
            </Row>
            <Btn small kind="ghost" icon="🎙" title="Рассказать голосом" onPress={() => router.push(`/voice?clientId=${sh.clientId}&propertyId=${sh.propertyId}`)} />
          </Card>
          {sh.outcome ? (
            <Row wrap>
              <Btn small kind="secondary" title="Повторный просмотр" onPress={() => router.push(`/showing/new?clientId=${sh.clientId}&propertyId=${sh.propertyId}`)} />
              <Btn small kind="secondary" title="Предложить другой объект" onPress={() => router.push(`/message?clientId=${sh.clientId}`)} />
            </Row>
          ) : null}
        </>
      ) : null}

      {sh.status === 'planned' ? (
        <>
          <Row wrap>
            <Btn small kind="ghost" title="Перенести" onPress={() => setResched((v) => !v)} />
            <Btn
              small
              kind="ghost"
              title="Отменить показ"
              onPress={async () => {
                if (!(await confirmAsync('Отменить показ?', 'Показ останется в истории как отменённый.'))) return;
                update((s) => ({ ...s, showings: s.showings.map((x) => (x.id === sh.id ? { ...x, status: 'canceled' } : x)) }));
              }}
            />
          </Row>
          {resched ? (
            <Card>
              <Row gap={6}>
                <View style={{ flex: 1 }}>
                  <Field label="Дата" value={newDate} onChangeText={setNewDate} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Время" value={newTime} onChangeText={setNewTime} />
                </View>
              </Row>
              <Btn
                small
                title="Сохранить новое время"
                onPress={() => {
                  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate) || !/^\d{1,2}:\d{2}$/.test(newTime)) return toast('Проверьте дату и время');
                  const [h, m] = newTime.split(':').map(Number);
                  const start = atLocal(newDate, h, m);
                  const dur = new Date(sh.endsAt).getTime() - new Date(sh.startsAt).getTime();
                  update((s) => ({ ...s, showings: s.showings.map((x) => (x.id === sh.id ? { ...x, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + dur).toISOString(), confirmationSentAt: undefined } : x)) }));
                  setText(showingConfirmationText({ ...sh, startsAt: start.toISOString() }, client, property, new Date()));
                  setResched(false);
                  toast('Показ перенесён — отправьте клиенту новое подтверждение');
                }}
              />
            </Card>
          ) : null}
        </>
      ) : null}
      <T small faint style={{ color: C.faint }}>Время — бишкекское.</T>
    </Screen>
  );
}
