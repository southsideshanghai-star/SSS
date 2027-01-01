// Ежедневный отчёт на одном экране: что изменилось за сутки, как объекты выглядят
// на фоне похожих предложений и какое действие стоит рассмотреть сегодня — и почему.
import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { buildDailyReport, type ReportItem } from '@/domain/report';
import { formatDateRu, localDate } from '@/domain/time';
import { formatNumber } from '@/domain/money';
import { getData, useStore } from '@/store/store';
import { isServerConfigured } from '@/services/server';
import { Banner, Btn, C, Card, Chip, Empty, H2, Row, Screen, T } from '@/ui/kit';

const FLAG: Record<ReportItem['flags'][number], { label: string; tone: 'danger' | 'warn' | 'info' | 'violet' }> = {
  removed: { label: 'снято', tone: 'danger' },
  missing: { label: 'нет замера за сегодня', tone: 'warn' },
  baseline: { label: 'первый замер', tone: 'info' },
  no_contacts: { label: 'нет обращений', tone: 'danger' },
  falling: { label: 'просмотры падают', tone: 'warn' },
  insufficient: { label: 'мало аналогов', tone: 'violet' },
};

export default function Report() {
  const listings = useStore((s) => s.listings);
  const snapshots = useStore((s) => s.snapshots);
  const market = useStore((s) => s.market);
  const settings = useStore((s) => s.settings);
  const today = localDate();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const report = useMemo(() => buildDailyReport(getData(), today), [listings, snapshots, market, today]);
  return (
    <Screen testID="report-screen">
      <View>
        <T sub>Отчёт на {formatDateRu(report.date)} · публикаций {report.totals.listings}, с сегодняшним замером {report.totals.measuredToday}</T>
      </View>
      <Banner
        text={
          isServerConfigured()
            ? `Замеры собираются ежедневно в ${settings.reportTime} по Бишкеку из подключённых источников; остальное — импортом.`
            : `Сервер не подключён: отчёт строится из импортированных таблиц и скриншотов. Ежедневный сбор в ${settings.reportTime} включается после подключения сервера и доступа владельца к кабинетам площадок.`
        }
        action={<Btn small kind="secondary" title="Загрузить статистику" onPress={() => router.push('/import')} testID="report-import" />}
      />

      <H2>1. Что сделать сегодня</H2>
      {report.action ? (
        <Card tone="primary" onPress={() => router.push(`/property/${report.action!.propertyId}`)} testID="report-action">
          <T bold style={{ fontSize: 16 }}>{report.action.title}</T>
          <T sub>Почему: {report.action.why}</T>
        </Card>
      ) : (
        <Empty text="Срочных действий по объявлениям нет." />
      )}
      {report.otherActions.map((a) => (
        <Card key={a.title} onPress={() => router.push(`/property/${a.propertyId}`)}>
          <T bold>{a.title}</T>
          <T small sub>{a.why}</T>
        </Card>
      ))}

      <H2>2. Что изменилось за сутки</H2>
      {report.items.length ? null : <Empty text="Публикаций пока нет. Добавьте их в карточке объекта." />}
      {report.items.map((it) => (
        <Card key={it.listing.id} onPress={() => router.push(`/listing/${it.listing.id}`)} testID={`report-item-${it.listing.id}`}>
          <T bold>{it.title}</T>
          <T>{it.changeText}</T>
          {it.flags.length ? (
            <Row wrap gap={6}>
              {it.flags.map((f) => (
                <Chip key={f} label={FLAG[f].label} tone={FLAG[f].tone} />
              ))}
            </Row>
          ) : null}
        </Card>
      ))}

      <H2>3. На фоне похожих предложений</H2>
      {Array.from(new Map(report.items.map((i) => [i.property.id, i])).values()).map((it) => (
        <Card key={it.property.id} onPress={() => router.push(`/compare/${it.property.id}`)}>
          <T bold>{it.title.split(' · ').slice(0, 2).join(' · ')}</T>
          <T>{it.compareText}</T>
          {it.cma.stats && !it.cma.insufficient ? (
            <T small sub>
              Медиана {formatNumber(Math.round(it.cma.stats.medianPpm2Usd))} $/м² · уверенность: {it.cma.confidence}
            </T>
          ) : (
            <T small style={{ color: C.violet }}>Данных мало — вывод не делаю. Откройте, чтобы увидеть, чего не хватает.</T>
          )}
        </Card>
      ))}

      {report.notes.map((n) => (
        <T key={n} small faint>
          • {n}
        </T>
      ))}
    </Screen>
  );
}
