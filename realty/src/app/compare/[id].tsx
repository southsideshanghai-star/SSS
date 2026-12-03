// Сравнение с похожими предложениями и оценка (CMA): диапазон цены, медиана $/м²,
// число аналогов, дата анализа, ориентир стартовой цены. Агент может исключить
// аналог — расчёт пересчитывается. Подтверждённые собственные сделки — отдельно.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { PLATFORM_INFO } from '@/domain/listings';
import { analyze, type Comp } from '@/domain/market';
import { conversionLine, formatMoney, formatNumber } from '@/domain/money';
import { districtName } from '@/domain/geo';
import { formatDateRu, localDate } from '@/domain/time';
import { useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Empty, H2, KV, Row, Screen, T } from '@/ui/kit';
import { openUrl } from '@/ui/actions';

export default function CompareScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useStore((s) => s.properties.find((x) => x.id === id));
  const market = useStore((s) => s.market);
  const closedDeals = useStore((s) => s.closedDeals);
  const complexes = useStore((s) => s.complexes);
  const fx = useStore((s) => s.fx);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const today = localDate();
  const res = useMemo(
    () => (p ? analyze(p, market, closedDeals, fx, today, excluded, 6, (cid) => complexes.find((c) => c.id === cid)?.name) : null),
    [p, market, closedDeals, fx, today, excluded, complexes],
  );
  if (!p || !res) return <Empty text="Объект не найден." />;
  const toggle = (cid: string) => {
    const n = new Set(excluded);
    if (n.has(cid)) n.delete(cid);
    else n.add(cid);
    setExcluded(n);
  };
  const st = res.stats;

  return (
    <Screen testID="compare-screen">
      <Stack.Screen options={{ title: 'Сравнение и оценка' }} />
      <Card tone={res.insufficient ? 'warn' : 'primary'} testID="cma-summary">
        <T small sub>Анализ на {formatDateRu(res.date)} · аналогов: {st?.count ?? res.comps.length}</T>
        {st && !res.insufficient ? (
          <>
            <T bold style={{ fontSize: 18 }}>
              Диапазон: {formatMoney(st.rangeForSubjectUsd[0], 'USD')} – {formatMoney(st.rangeForSubjectUsd[1], 'USD')}
            </T>
            <T small faint>{conversionLine(st.rangeForSubjectUsd[0], 'USD', fx)} (нижняя граница)</T>
            <KV k="Медиана" v={`${formatNumber(Math.round(st.medianPpm2Usd))} $/м²`} />
            {st.subjectPpm2Usd ? <KV k="Ваш объект" v={`${formatNumber(Math.round(st.subjectPpm2Usd))} $/м²${st.diffPct != null ? ` (${st.diffPct > 0 ? '+' : ''}${st.diffPct}% к медиане)` : ''}`} /> : null}
            {st.suggestedStartUsd ? <KV k="Ориентир старта" v={formatMoney(st.suggestedStartUsd, 'USD')} /> : null}
          </>
        ) : (
          <T bold>Данных недостаточно для оценки</T>
        )}
        <Row gap={6}>
          <Chip label={`Уверенность: ${res.confidence}`} tone={res.confidence === 'высокая' ? 'primary' : res.confidence === 'средняя' ? 'info' : 'warn'} />
        </Row>
        <T small>{res.confidenceText}</T>
      </Card>

      {res.explanation.length ? (
        <Card>
          <T bold>Простыми словами</T>
          {res.explanation.map((e, i) => (
            <T key={i}>• {e}</T>
          ))}
        </Card>
      ) : null}
      {res.toClarify.length ? <Banner tone="warn" text={`Чтобы оценка была точнее, уточните в карточке: ${res.toClarify.join(', ')}.`} /> : null}

      <H2>Аналоги ({res.comps.length})</H2>
      {res.comps.length ? null : <Empty text="Похожих объявлений в базе нет. Импортируйте объявления района (таблицей) — и сравнение появится." />}
      {res.comps.map((c) => (
        <CompCard key={c.item.id} c={c} onToggle={() => toggle(c.item.id)} excluded={false} />
      ))}
      {res.excluded.length ? <H2>Исключены вами ({res.excluded.length})</H2> : null}
      {res.excluded.map((c) => (
        <CompCard key={c.item.id} c={c} onToggle={() => toggle(c.item.id)} excluded />
      ))}

      <H2>Мои подтверждённые сделки</H2>
      {res.closedDeals.length ? (
        res.closedDeals.map((d) => (
          <Card key={d.deal.id}>
            <T bold>
              {formatMoney(d.deal.price, d.deal.currency)} · {formatNumber(Math.round(d.ppm2Usd))} $/м²
            </T>
            <T small sub>
              {[districtName(d.deal.districtId), d.deal.complexName ? `ЖК «${d.deal.complexName}»` : d.deal.series, d.deal.rooms ? `${d.deal.rooms}-комн.` : '', d.deal.areaTotal ? `${d.deal.areaTotal} м²` : ''].filter(Boolean).join(' · ')}
            </T>
            <T small faint>
              Закрыта {formatDateRu(d.deal.closedAt)} · {d.deal.verified ? 'цена подтверждена' : 'не подтверждена'} · {d.reasons.join(', ')}
            </T>
          </Card>
        ))
      ) : (
        <Empty text="Подходящих закрытых сделок нет." />
      )}
      <T small faint>Цены объявлений — это цены предложения, а не сделок. Закрытые сделки показаны отдельно и в медиану не входят.</T>
    </Screen>
  );
}

function CompCard({ c, onToggle, excluded }: { c: Comp; onToggle: () => void; excluded: boolean }) {
  const m = c.item;
  return (
    <Card style={excluded ? { opacity: 0.55 } : undefined} testID={`comp-${m.id}`}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T bold>
            {formatMoney(m.price, m.currency)} · {formatNumber(Math.round(c.ppm2Usd))} $/м²
          </T>
          <T small sub>
            {[districtName(m.districtId), m.complexName ? `ЖК «${m.complexName}»` : m.series, m.rooms ? `${m.rooms}-комн.` : '', m.areaTotal ? `${m.areaTotal} м²` : '', m.floor ? `${m.floor}/${m.floorsTotal ?? '?'} эт.` : '', m.condition].filter(Boolean).join(' · ')}
          </T>
          <T small faint>
            {PLATFORM_INFO[m.platform].title}
            {m.publishedAt ? ` · опубл. ${formatDateRu(m.publishedAt)}` : ''}
            {c.duplicates.length ? ` · то же объявление на: ${c.duplicates.map((d) => PLATFORM_INFO[d.platform].title).join(', ')}` : ''}
            {m.isDemo ? ' · демо' : ''}
          </T>
        </View>
        <Btn small kind="ghost" title={excluded ? 'Вернуть' : 'Исключить'} onPress={onToggle} testID={`comp-toggle-${m.id}`} />
      </Row>
      {c.reasons.length ? <T small style={{ color: C.primaryDark }}>Почему выбран: {c.reasons.join(', ')}</T> : null}
      {c.differences.length ? <T small style={{ color: C.warn }}>Отличия: {c.differences.join(', ')}</T> : null}
      <Row wrap gap={6}>
        {[m, ...c.duplicates].filter((x) => x.url).map((x) => (
          <Btn key={x.id} small kind="secondary" title={`Открыть на ${PLATFORM_INFO[x.platform].title}`} onPress={() => openUrl(x.url!)} />
        ))}
      </Row>
    </Card>
  );
}
