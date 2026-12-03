// «Сегодня»: сначала то, что требует действия, затем план дня и сводка по объявлениям.
import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { acceptSuggestion, clientTitle, completeTask, dismissSuggestion, setShowingOutcome, todayView } from '@/domain/ops';
import { buildDailyReport } from '@/domain/report';
import { dueStart, formatDateRu, hhmm, humanDay, localDate, toLocal } from '@/domain/time';
import { propertyLabel } from '@/domain/nlp/parse';
import { routeLinks } from '@/domain/geo';
import { getData, useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Empty, H1, H2, Row, Screen, T } from '@/ui/kit';
import { ShowingLine, TaskRow } from '@/ui/rows';
import { useHasDemo, useNow } from '@/ui/hooks';
import { openUrl } from '@/ui/actions';
import { toast } from '@/ui/toast';

const DOW = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

export default function Today() {
  const now = useNow();
  const update = useStore((s) => s.update);
  const tasks = useStore((s) => s.tasks);
  const showings = useStore((s) => s.showings);
  const listings = useStore((s) => s.listings);
  const snapshots = useStore((s) => s.snapshots);
  const deals = useStore((s) => s.deals);
  const documents = useStore((s) => s.documents);
  const clients = useStore((s) => s.clients);
  const properties = useStore((s) => s.properties);
  const hasDemo = useHasDemo();
  const today = localDate(now);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => todayView(getData(), now), [tasks, showings, now]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const report = useMemo(() => buildDailyReport(getData(), today), [listings, snapshots, properties, today]);
  const local = toLocal(now);
  const next = view.nextShowing;
  const nextClient = clients.find((c) => c.id === next?.clientId);
  const nextProperty = properties.find((p) => p.id === next?.propertyId);
  const minutesTo = next ? Math.round((new Date(next.startsAt).getTime() - now.getTime()) / 60_000) : 0;
  const activeDeals = deals.filter((d) => d.stage !== 'закрыта' && d.stage !== 'сорвалась');
  // ближайшие шаги после сегодняшнего дня
  const upcoming = useMemo(
    () =>
      tasks
        .filter((t) => t.status === 'open')
        .map((t) => ({ t, st: dueStart(t.due) }))
        .filter((x) => x.st && localDate(x.st) > today)
        .sort((a, b) => a.st!.getTime() - b.st!.getTime())
        .slice(0, 4)
        .map((x) => x.t),
    [tasks, today],
  );
  const actionCount = view.pendingOutcome.length + view.overdue.length + view.calls.length + view.suggestions.length;

  return (
    <Screen testID="today-screen" bottomInset={90}>
      <View>
        <T sub>{DOW[local.dow]}, {formatDateRu(today)} · Бишкек</T>
        <H1>{actionCount ? `Требует внимания: ${actionCount}` : 'Сегодня всё под контролем'}</H1>
      </View>
      {hasDemo ? (
        <Banner tone="warn" text="Сейчас открыты демонстрационные клиенты и объекты Бишкека (помечены «демо»). Ваши реальные записи хранятся отдельно; демо можно убрать в настройках." />
      ) : null}

      {next ? (
        <Card tone="primary" testID="next-showing">
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold style={{ color: C.primaryDark }}>Ближайший показ</T>
            <Chip label={minutesTo > 0 ? (minutesTo < 120 ? `через ${minutesTo} мин` : `${humanDay(localDate(next.startsAt), today)}, ${hhmm(next.startsAt)}`) : 'идёт сейчас'} tone="primary" />
          </Row>
          <T bold style={{ fontSize: 17 }}>{hhmm(next.startsAt)} · {nextClient ? clientTitle(nextClient) : 'Клиент'}</T>
          <T sub>{nextProperty ? propertyLabel(nextProperty) : ''}</T>
          {next.meetingPoint ? <T small>Встреча: {next.meetingPoint}</T> : null}
          {next.accessContact ? <T small sub>Доступ: {next.accessContact}</T> : null}
          <Row wrap>
            <Btn small title={next.confirmationSentAt ? 'Сообщение отправлено' : 'Подтвердить клиенту'} kind={next.confirmationSentAt ? 'ghost' : 'primary'} onPress={() => router.push(`/showing/${next.id}`)} />
            {nextProperty?.location ? <Btn small kind="secondary" icon="🧭" title="Маршрут" onPress={() => openUrl(routeLinks(nextProperty.location!)[0].url)} /> : null}
          </Row>
        </Card>
      ) : (
        <Card>
          <T sub>Показов не запланировано.</T>
          <Btn small kind="secondary" title="Назначить показ" onPress={() => router.push('/showing/new')} />
        </Card>
      )}

      {view.pendingOutcome.length ? <H2>Чем закончился показ?</H2> : null}
      {view.pendingOutcome.map((sh) => {
        const c = clients.find((x) => x.id === sh.clientId);
        const p = properties.find((x) => x.id === sh.propertyId);
        const set = (o: 'liked' | 'rejected' | 'thinking') => {
          update((s) => setShowingOutcome(s, sh.id, o, undefined, new Date()));
          toast(o === 'thinking' ? 'Отмечено «Думает». Предложил дату, когда напомнить о себе.' : 'Итог показа сохранён');
        };
        return (
          <Card key={sh.id} tone="warn" testID={`outcome-${sh.id}`}>
            <T bold>{c ? clientTitle(c) : 'Клиент'} · {humanDay(localDate(sh.startsAt), today)}, {hhmm(sh.startsAt)}</T>
            <T small sub>{p ? propertyLabel(p) : ''}</T>
            <Row wrap>
              <Btn small title="Понравилось" icon="👍" onPress={() => set('liked')} />
              <Btn small kind="secondary" title="Не подошло" icon="👎" onPress={() => set('rejected')} />
              <Btn small kind="secondary" title="Думает" icon="🤔" onPress={() => set('thinking')} />
            </Row>
            <Btn small kind="ghost" icon="🎙" title="Рассказать голосом" onPress={() => router.push(`/voice?clientId=${sh.clientId}&propertyId=${sh.propertyId}`)} />
          </Card>
        );
      })}

      {view.overdue.length ? <H2>Просрочено</H2> : null}
      {view.overdue.map((t) => (
        <TaskRow key={t.id} task={t} now={now} testID={`task-${t.id}`} onDone={() => update((s) => completeTask(s, t.id, new Date()))} />
      ))}

      {view.calls.length ? <H2>Обещанные звонки</H2> : null}
      {view.calls.map((t) => (
        <TaskRow key={t.id} task={t} now={now} testID={`task-${t.id}`} onDone={() => update((s) => completeTask(s, t.id, new Date()))} />
      ))}

      <H2 right={<Btn small kind="ghost" title="Все задачи" onPress={() => router.push('/tasks')} />}>Задачи на сегодня</H2>
      {view.todayTasks.length ? (
        view.todayTasks.map((t) => <TaskRow key={t.id} task={t} now={now} testID={`task-${t.id}`} onDone={() => update((s) => completeTask(s, t.id, new Date()))} />)
      ) : (
        <Empty text="На сегодня других задач нет." />
      )}

      {upcoming.length ? <H2>Следующие шаги</H2> : null}
      {upcoming.map((t) => (
        <TaskRow key={t.id} task={t} now={now} testID={`upcoming-${t.id}`} onDone={() => update((s) => completeTask(s, t.id, new Date()))} />
      ))}

      {view.suggestions.length ? <H2>Ассистент предлагает</H2> : null}
      {view.suggestions.map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          now={now}
          testID={`sugg-${t.id}`}
          onAccept={() => {
            update((s) => acceptSuggestion(s, t.id));
            toast('Добавлено в задачи');
          }}
          onDismiss={() => update((s) => dismissSuggestion(s, t.id))}
        />
      ))}

      {view.todayShowings.length > 1 ? <H2 right={<Btn small kind="ghost" title="Все показы" onPress={() => router.push('/showings')} />}>Показы сегодня</H2> : null}
      {view.todayShowings.length > 1 ? view.todayShowings.map((sh) => <ShowingLine key={sh.id} showing={sh} now={now} />) : null}

      <H2 right={<Btn small kind="ghost" title="Отчёт" onPress={() => router.push('/report')} testID="open-report" />}>Объявления за сутки</H2>
      <Card onPress={() => router.push('/report')} testID="listings-summary">
        <T small sub>
          Публикаций: {report.totals.listings} · с замером за сегодня: {report.totals.measuredToday}
        </T>
        {report.action ? (
          <View style={{ gap: 2 }}>
            <T bold>Стоит рассмотреть: {report.action.title}</T>
            <T small sub>{report.action.why}</T>
          </View>
        ) : (
          <T sub>Данных пока мало — загрузите статистику публикаций.</T>
        )}
        {report.items.slice(0, 3).map((it) => (
          <T key={it.listing.id} small>
            • {it.title}: {it.changeText}
          </T>
        ))}
      </Card>

      {activeDeals.length ? <H2>Сделки</H2> : null}
      {activeDeals.map((d) => {
        const p = properties.find((x) => x.id === d.propertyId);
        const docs = documents.filter((x) => x.dealId === d.id);
        const done = docs.filter((x) => x.status === 'verified').length;
        const attention = docs.filter((x) => x.status === 'needs_check' || x.status === 'need_request').length;
        return (
          <Card key={d.id} onPress={() => router.push(`/deal/${d.id}`)} tone={attention ? 'warn' : undefined}>
            <T bold>{p ? propertyLabel(p) : 'Объект'}</T>
            <T small sub>
              {d.stage}
              {d.dealDate ? ` · сделка ${humanDay(d.dealDate, today)}` : ''} · документы: проверено {done} из {docs.length}
              {attention ? `, требуют действия: ${attention}` : ''}
            </T>
          </Card>
        );
      })}

      <H2>Разделы</H2>
      <Row wrap>
        <Btn small kind="secondary" icon="📅" title="Показы" onPress={() => router.push('/showings')} />
        <Btn small kind="secondary" icon="✅" title="Задачи" onPress={() => router.push('/tasks')} />
        <Btn small kind="secondary" icon="📊" title="Отчёт" onPress={() => router.push('/report')} />
        <Btn small kind="secondary" icon="🔎" title="Поиск по базе" onPress={() => router.push('/search')} testID="open-search" />
        <Btn small kind="secondary" icon="🏗" title="Застройщики и ЖК" onPress={() => router.push('/developers')} />
        <Btn small kind="secondary" icon="⚙️" title="Настройки" onPress={() => router.push('/settings')} testID="open-settings" />
      </Row>
      <T small faint>Время везде — бишкекское (UTC+6).</T>
    </Screen>
  );
}
