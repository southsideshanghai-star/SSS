// Все показы: предстоящие по дням и прошедшие.
import { Fragment } from 'react';
import { router } from 'expo-router';
import { humanDay, localDate } from '@/domain/time';
import { useStore } from '@/store/store';
import { Btn, Empty, H2, Screen } from '@/ui/kit';
import { ShowingLine } from '@/ui/rows';
import { useNow } from '@/ui/hooks';

export default function Showings() {
  const now = useNow();
  const showings = useStore((s) => s.showings);
  const today = localDate(now);
  const upcoming = showings.filter((s) => s.status === 'planned').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = showings.filter((s) => s.status !== 'planned').sort((a, b) => b.startsAt.localeCompare(a.startsAt)).slice(0, 30);
  const days = Array.from(new Set(upcoming.map((s) => localDate(s.startsAt))));
  return (
    <Screen testID="showings-screen">
      <Btn icon="＋" title="Назначить показ" onPress={() => router.push('/showing/new')} />
      {days.length ? null : <Empty text="Запланированных показов нет." />}
      {days.map((d) => (
        <Fragment key={d}>
          <H2>{humanDay(d, today)}</H2>
          {upcoming
            .filter((s) => localDate(s.startsAt) === d)
            .map((s) => (
              <ShowingLine key={s.id} showing={s} now={now} />
            ))}
        </Fragment>
      ))}
      {past.length ? <H2>Прошедшие</H2> : null}
      {past.map((s) => (
        <ShowingLine key={s.id} showing={s} now={now} />
      ))}
    </Screen>
  );
}
