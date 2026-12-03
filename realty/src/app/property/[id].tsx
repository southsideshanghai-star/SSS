// Карточка объекта: все параметры (неизвестные остаются пустыми), расположение,
// личный комментарий агента отдельно от текста для клиента, публикации на площадках,
// подходящие клиенты, показы, сделка.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { districtName, routeLinks } from '@/domain/geo';
import { conversionLine, formatMoney, pricePerM2Usd, formatNumber } from '@/domain/money';
import { headline } from '@/domain/messages';
import { clientTitle, matchingRequests, requestText } from '@/domain/ops';
import { PLATFORM_INFO, last24 } from '@/domain/listings';
import { uuid } from '@/domain/id';
import { DEAL_CHECKLIST } from '@/domain/deals';
import { formatDateRu, humanDateTime, localDate } from '@/domain/time';
import type { DealDocument, Listing, Platform, PropertyStatus } from '@/domain/types';
import { useStore } from '@/store/store';
import { useShallow } from 'zustand/react/shallow';
import { Banner, Btn, C, Card, Chip, DemoBadge, Divider, Empty, Field, H2, KV, Row, Screen, Segmented, T } from '@/ui/kit';
import { ClientRow, ShowingLine } from '@/ui/rows';
import { confirmAsync, openUrl } from '@/ui/actions';
import { useNow } from '@/ui/hooks';
import { toast } from '@/ui/toast';

const STATUSES: PropertyStatus[] = ['черновик', 'в работе', 'задаток', 'продан', 'сдан', 'снят'];


export default function PropertyCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow();
  const today = localDate(now);
  const p = useStore((s) => s.properties.find((x) => x.id === id));
  const fx = useStore((s) => s.fx);
  const clients = useStore((s) => s.clients);
  const requests = useStore((s) => s.requests);
  const listings = useStore(useShallow((s) => s.listings.filter((l) => l.propertyId === id)));
  const snapshots = useStore((s) => s.snapshots);
  const showings = useStore(useShallow((s) => s.showings.filter((x) => x.propertyId === id).sort((a, b) => b.startsAt.localeCompare(a.startsAt))));
  const interactions = useStore(useShallow((s) => s.interactions.filter((i) => i.propertyId === id).sort((a, b) => b.at.localeCompare(a.at))));
  const complexes = useStore((s) => s.complexes);
  const deal = useStore((s) => s.deals.find((d) => d.propertyId === id && d.stage !== 'сорвалась'));
  const update = useStore((s) => s.update);
  const [addListing, setAddListing] = useState(false);

  if (!p) return <Empty text="Объект не найден или удалён." />;
  const complex = complexes.find((c) => c.id === p.complexId);
  const owner = clients.find((c) => c.id === p.ownerClientId);
  const matches = matchingRequests(p, requests, { fx });
  const ppm2 = pricePerM2Usd(p.price, p.currency, p.areaTotal, fx);
  const missing = [
    !p.rooms && p.propertyType === 'квартира' ? 'комнаты' : '',
    !p.areaTotal ? 'площадь' : '',
    !p.floor && p.propertyType === 'квартира' ? 'этаж' : '',
    !p.condition ? 'состояние' : '',
    !p.price ? 'цена' : '',
    !p.address ? 'адрес' : '',
  ].filter(Boolean);

  const setStatus = (status: PropertyStatus) => update((s) => ({ ...s, properties: s.properties.map((x) => (x.id === id ? { ...x, status, updatedAt: new Date().toISOString() } : x)) }));
  const startDeal = () => {
    const dealId = uuid();
    const docs: DealDocument[] = DEAL_CHECKLIST.map((title) => ({ id: uuid(), dealId, title, status: 'need_request' }));
    update((s) => ({
      ...s,
      deals: [...s.deals, { id: dealId, propertyId: id!, sellerClientId: p.ownerClientId, stage: 'подготовка' }],
      documents: [...s.documents, ...docs],
    }));
    router.push(`/deal/${dealId}`);
  };

  return (
    <Screen testID="property-card">
      <Stack.Screen options={{ title: [p.rooms ? `${p.rooms}-комн.` : p.propertyType, districtName(p.districtId)].filter(Boolean).join(', ') || 'Объект' }} />
      <Card>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <T bold style={{ fontSize: 18, flex: 1 }}>{headline(p).split(' — ')[0]}</T>
          <DemoBadge show={p.isDemo} />
        </Row>
        <T bold style={{ fontSize: 22, color: C.primaryDark }} testID="property-price">
          {p.price ? `${formatMoney(p.price, p.currency)}${p.dealType === 'rent' ? ' / мес.' : ''}` : 'Цена не указана'}
        </T>
        {p.price ? <T small sub>{conversionLine(p.price, p.currency, fx)}</T> : null}
        {ppm2 ? <T small sub>≈ {formatNumber(Math.round(ppm2))} $/м²</T> : null}
        <Row wrap gap={6}>
          <Chip label={p.dealType === 'rent' ? 'Аренда' : 'Продажа'} tone={p.dealType === 'rent' ? 'violet' : 'primary'} />
          {STATUSES.map((s) => (
            <Chip key={s} label={s} active={p.status === s} onPress={() => setStatus(s)} />
          ))}
        </Row>
      </Card>

      <Row wrap>
        <Btn icon="✏️" title="Изменить" onPress={() => router.push(`/property/edit?id=${id}`)} testID="property-edit" />
        <Btn kind="secondary" icon="🎙" title="Заметка" onPress={() => router.push(`/voice?propertyId=${id}`)} />
        <Btn kind="secondary" icon="📅" title="Показ" onPress={() => router.push(`/showing/new?propertyId=${id}`)} testID="property-showing" />
      </Row>
      <Row wrap>
        <Btn small kind="ghost" icon="📊" title="Сравнение и оценка" onPress={() => router.push(`/compare/${id}`)} testID="property-compare" />
        <Btn small kind="ghost" icon="📝" title="Тексты объявления" onPress={() => router.push(`/message?propertyId=${id}`)} testID="property-texts" />
        <Btn small kind="ghost" icon="🖼" title={`Фото (${p.photos.length})`} onPress={() => router.push(`/photos/${id}`)} />
        {deal ? <Btn small kind="ghost" icon="📁" title="Сделка и документы" onPress={() => router.push(`/deal/${deal.id}`)} /> : <Btn small kind="ghost" icon="📁" title="Начать сделку" onPress={startDeal} />}
      </Row>

      <H2>Расположение</H2>
      <Card>
        <KV k="Район" v={districtName(p.districtId) || undefined} />
        <KV k="Микрорайон" v={p.microdistrict} />
        <KV k="Адрес" v={p.address} />
        <KV k="Ориентир" v={p.landmark} />
        {p.location ? (
          <Row wrap gap={6}>
            {p.locationPrecision === 'approximate' ? <Chip label="Примерное расположение" tone="warn" /> : <Chip label="Точка на карте" tone="primary" />}
          </Row>
        ) : (
          <Banner tone="warn" text="Точка на карте не указана." />
        )}
        <Row wrap>
          <Btn small kind="secondary" icon="📍" title={p.location ? 'Показать на карте' : 'Указать на карте'} onPress={() => router.navigate(`/map?propertyId=${id}${p.location ? '' : '&mode=place'}`)} testID="property-on-map" />
          {p.location ? <Btn small kind="ghost" title="Переместить метку" onPress={() => router.navigate(`/map?propertyId=${id}&mode=place`)} /> : null}
          {p.location ? routeLinks(p.location).map((r) => <Btn key={r.title} small kind="ghost" title={r.title} onPress={() => openUrl(r.url)} />) : null}
        </Row>
      </Card>

      <H2>Параметры</H2>
      <Card>
        <KV k="Тип" v={p.propertyType} />
        <KV k="Комнат" v={p.rooms} />
        <KV k="Площадь" v={p.areaTotal ? `${p.areaTotal} м²` : undefined} />
        <KV k="Кухня" v={p.areaKitchen ? `${p.areaKitchen} м²` : undefined} />
        <KV k="Этаж" v={p.floor ? `${p.floor}${p.floorsTotal ? ` из ${p.floorsTotal}` : ''}` : undefined} />
        <KV k="Серия" v={p.series} />
        <KV k="ЖК" v={complex ? complex.name : undefined} />
        <KV k="Состояние" v={p.condition} />
        <KV k="Собственник" v={owner ? clientTitle(owner) : undefined} />
        <KV k="Доступ / ключи" v={p.accessContact} />
        {missing.length ? <T small faint>Не заполнено: {missing.join(', ')}. Эти поля не попадут в объявления.</T> : null}
        {complex ? <Btn small kind="ghost" title={`ЖК «${complex.name}» — застройщик`} onPress={() => router.push(`/developer/${complex.developerId}`)} /> : null}
      </Card>

      <Card style={{ backgroundColor: C.violetSoft }}>
        <T bold style={{ color: C.violet }}>🔒 Мой комментарий (клиенту не показывается)</T>
        <T>{p.agentComment || '—'}</T>
      </Card>
      <Card>
        <T bold>Текст для клиента</T>
        <T>{p.clientText || '—'}</T>
      </Card>

      <H2 right={<Btn small kind="ghost" title="＋ Публикация" onPress={() => setAddListing((v) => !v)} testID="add-listing" />}>Публикации</H2>
      {addListing ? <ListingForm propertyId={id!} price={p.price} currency={p.currency} onDone={() => setAddListing(false)} /> : null}
      {listings.length ? null : <Empty text="Публикаций нет. Одна квартира может быть размещена на нескольких площадках — добавьте каждую." />}
      {listings.map((l) => {
        const ch = last24(l, snapshots, today);
        return (
          <Card key={l.id} onPress={() => router.push(`/listing/${l.id}`)} testID={`listing-${l.platform}`}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T bold>{PLATFORM_INFO[l.platform].title}</T>
              <Chip label={l.status === 'active' ? 'активно' : l.status === 'removed' ? 'снято' : 'пауза'} tone={l.status === 'active' ? 'primary' : 'danger'} />
            </Row>
            {l.title ? <T small sub>{l.title}</T> : null}
            <T small>
              {ch.kind === 'ok'
                ? `За ${ch.spanDays > 1 ? `${ch.spanDays} дн.` : 'сутки'}: +${ch.delta.views ?? 0} просм.${ch.delta.contacts != null ? `, ${ch.delta.contacts} обращ.` : ''}`
                : ch.kind === 'baseline'
                  ? 'Первый замер — начальное значение'
                  : ch.kind === 'missing_today'
                    ? 'Сегодня замера нет'
                    : ch.kind === 'removed'
                      ? `Снято с ${formatDateRu(ch.since)}`
                      : 'Замеров нет'}
            </T>
          </Card>
        );
      })}

      {matches.length ? <H2>Подходит клиентам</H2> : null}
      {matches.map((r) => {
        const c = clients.find((x) => x.id === r.clientId);
        return c ? <ClientRow key={r.id} c={c} subtitle={requestText(r)} /> : null;
      })}

      {showings.length ? <H2>Показы</H2> : null}
      {showings.map((sh) => (
        <ShowingLine key={sh.id} showing={sh} now={now} />
      ))}

      {interactions.length ? <H2>История</H2> : null}
      {interactions.length ? (
        <Card>
          {interactions.slice(0, 20).map((i, idx) => (
            <View key={i.id}>
              {idx ? <Divider /> : null}
              <T small faint>{humanDateTime(i.at, today)}</T>
              <T>{i.text}</T>
            </View>
          ))}
        </Card>
      ) : null}

      <Btn
        kind="ghost"
        title="Удалить объект"
        onPress={async () => {
          if (!(await confirmAsync('Удалить объект?', 'Публикации и показы по объекту тоже будут удалены.'))) return;
          const lids = new Set(listings.map((l) => l.id));
          update((s) => ({
            ...s,
            properties: s.properties.filter((x) => x.id !== id),
            listings: s.listings.filter((l) => l.propertyId !== id),
            snapshots: s.snapshots.filter((x) => !lids.has(x.listingId)),
            showings: s.showings.filter((x) => x.propertyId !== id),
            links: s.links.filter((l) => l.propertyId !== id),
          }));
          toast('Объект удалён');
          router.back();
        }}
      />
    </Screen>
  );
}

function ListingForm({ propertyId, price, currency, onDone }: { propertyId: string; price?: number; currency?: 'USD' | 'KGS'; onDone: () => void }) {
  const update = useStore((s) => s.update);
  const [platform, setPlatform] = useState<Platform>('house_kg');
  const [url, setUrl] = useState('');
  const [externalId, setExternalId] = useState('');
  const [published, setPublished] = useState(localDate());
  return (
    <Card testID="listing-form">
      <Segmented
        value={platform}
        onChange={setPlatform}
        options={[
          { value: 'house_kg', label: 'House.kg' },
          { value: 'lalafo', label: 'Lalafo' },
          { value: 'instagram', label: 'Instagram' },
          { value: 'other', label: 'Другое' },
        ]}
      />
      <Field label="Ссылка на объявление" value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" placeholder="https://…" />
      <Field label="Номер объявления (если есть)" value={externalId} onChangeText={setExternalId} />
      <Field label="Дата публикации (ГГГГ-ММ-ДД)" value={published} onChangeText={setPublished} />
      <T small faint>{PLATFORM_INFO[platform].note}</T>
      <Btn
        title="Добавить публикацию"
        onPress={() => {
          const l: Listing = {
            id: uuid(),
            propertyId,
            platform,
            url: url.trim() || undefined,
            externalId: externalId.trim() || /(\d{5,})/.exec(url)?.[1] || undefined,
            price,
            currency,
            status: 'active',
            publishedAt: /^\d{4}-\d{2}-\d{2}$/.test(published) ? published : undefined,
            counterMode: 'cumulative',
            createdAt: new Date().toISOString(),
          };
          update((s) => ({ ...s, listings: [...s.listings, l] }));
          toast('Публикация добавлена. Статистику можно загрузить в разделе «Импорт».');
          onDone();
        }}
      />
    </Card>
  );
}
