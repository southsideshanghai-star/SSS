// «Карта»: объекты на карте Бишкека. Долгое нажатие ставит точку, поиск по адресу
// и ориентиру, метку можно перетащить. По нажатию на метку — карточка снизу.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LeafletMap, type MapHandle } from '@/components/map/LeafletMap';
import type { MapEvent, MapMarker } from '@/components/map/leafletHtml';
import { cityById, districtName, districtsOfCity, nearestDistrict, norm, routeLinks, searchPlaces } from '@/domain/geo';
import { conversionLine, formatMoney, shortMoney, toUsd } from '@/domain/money';
import { propertyLabel } from '@/domain/nlp/parse';
import type { DealType, LatLng, PropertyStatus } from '@/domain/types';
import { useStore } from '@/store/store';
import { Btn, C, Chip, Field, Row, T } from '@/ui/kit';
import { openUrl } from '@/ui/actions';
import { toast } from '@/ui/toast';

interface Filters {
  districtIds: string[];
  minUsd?: number;
  maxUsd?: number;
  rooms: number[];
  deal: DealType | 'all';
  statuses: PropertyStatus[];
}
const DEFAULT_FILTERS: Filters = { districtIds: [], rooms: [], deal: 'all', statuses: ['в работе', 'задаток'] };
const ALL_STATUSES: PropertyStatus[] = ['в работе', 'задаток', 'черновик', 'продан', 'сдан', 'снят'];

type Draft = { point: LatLng; approximate: boolean; label?: string };

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ propertyId?: string; mode?: string }>();
  const properties = useStore((s) => s.properties);
  const interactions = useStore((s) => s.interactions);
  const fx = useStore((s) => s.fx);
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.update);
  const city = cityById(settings.cityId) ?? cityById('bishkek')!;
  const map = useRef<MapHandle>(null);
  const ready = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [attachOpen, setAttachOpen] = useState(false);

  // переход из карточки объекта: «Указать на карте». Выбор метки — сразу при смене
  // параметров (во время отрисовки), перелёт карты — в эффекте.
  const paramKey = params.propertyId ? `${params.propertyId}|${params.mode ?? ''}` : '';
  const [handledKey, setHandledKey] = useState('');
  if (paramKey !== handledKey) {
    setHandledKey(paramKey);
    if (params.propertyId && properties.some((x) => x.id === params.propertyId)) {
      setSelectedId(params.propertyId);
      if (params.mode === 'place') setDragId(params.propertyId);
    }
  }
  useEffect(() => {
    if (!params.propertyId) return;
    const p = properties.find((x) => x.id === params.propertyId);
    if (!p) return;
    const target = p.location ?? (p.districtId ? districtsOfCity(city.id).find((d) => d.id === p.districtId)?.center : undefined);
    if (target) setTimeout(() => map.current?.send({ type: 'flyTo', lat: target.lat, lng: target.lng, zoom: 16 }), 400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.propertyId, params.mode]);

  const visible = useMemo(
    () =>
      properties.filter((p) => {
        if (!p.location) return false;
        if (p.id === dragId || p.id === selectedId) return true;
        if (filters.deal !== 'all' && p.dealType !== filters.deal) return false;
        if (filters.statuses.length && !filters.statuses.includes(p.status)) return false;
        if (filters.districtIds.length && (!p.districtId || !filters.districtIds.includes(p.districtId))) return false;
        if (filters.rooms.length && (!p.rooms || !filters.rooms.some((r) => (r >= 4 ? p.rooms! >= 4 : p.rooms === r)))) return false;
        if ((filters.minUsd || filters.maxUsd) && p.price && p.currency) {
          const usd = toUsd(p.price, p.currency, fx);
          if (filters.minUsd && usd < filters.minUsd) return false;
          if (filters.maxUsd && usd > filters.maxUsd) return false;
        }
        return true;
      }),
    [properties, filters, fx, dragId, selectedId],
  );

  const markers: MapMarker[] = useMemo(
    () =>
      visible.map((p) => ({
        id: p.id,
        lat: p.location!.lat,
        lng: p.location!.lng,
        label: p.price ? shortMoney(p.price, p.currency) : p.rooms ? `${p.rooms}к` : '•',
        approximate: p.locationPrecision === 'approximate',
        selected: p.id === selectedId,
        rent: p.dealType === 'rent',
        muted: p.status !== 'в работе' && p.status !== 'задаток',
        draggable: p.id === dragId,
      })),
    [visible, selectedId, dragId],
  );

  const pushMarkers = useCallback(() => {
    if (ready.current) map.current?.send({ type: 'setMarkers', markers });
  }, [markers]);
  useEffect(pushMarkers, [pushMarkers]);
  useEffect(() => {
    if (ready.current) map.current?.send({ type: 'setDraft', point: draft?.point ?? null });
  }, [draft]);

  const setLocation = (id: string, point: LatLng, approximate: boolean) => {
    const d = nearestDistrict(point, city.id);
    update((s) => ({
      ...s,
      properties: s.properties.map((p) =>
        p.id === id ? { ...p, location: point, locationPrecision: approximate ? 'approximate' : 'exact', districtId: p.districtId ?? d?.id, updatedAt: new Date().toISOString() } : p,
      ),
    }));
  };

  const onEvent = (e: MapEvent) => {
    switch (e.type) {
      case 'ready':
        ready.current = true;
        map.current?.send({ type: 'setMarkers', markers });
        if (draft) map.current?.send({ type: 'setDraft', point: draft.point });
        break;
      case 'longpress':
        if (dragId) {
          setLocation(dragId, { lat: e.lat, lng: e.lng }, false);
          toast('Метка перенесена');
        } else {
          setSelectedId(null);
          setDraft({ point: { lat: e.lat, lng: e.lng }, approximate: false });
        }
        break;
      case 'markerTap':
        setDraft(null);
        setSelectedId(e.id);
        break;
      case 'markerMoved':
        setLocation(e.id, { lat: e.lat, lng: e.lng }, false);
        toast('Точка сохранена');
        break;
      case 'draftMoved':
        setDraft((d) => (d ? { ...d, point: { lat: e.lat, lng: e.lng }, approximate: false } : d));
        break;
      case 'mapTap':
        if (!dragId) setSelectedId(null);
        setAttachOpen(false);
        break;
    }
  };

  // поиск: районы и ориентиры из справочника + адреса объектов
  const results = useMemo(() => {
    if (query.trim().length < 2) return [];
    const nq = norm(query);
    const places = searchPlaces(query, city.id).map((m) => ({ key: `${m.kind}-${m.id}`, title: m.name, sub: m.kind === 'landmark' ? 'ориентир' : 'район', point: m.center, approximate: true, propertyId: undefined as string | undefined }));
    const props = properties
      .filter((p) => p.location && norm([p.address, p.landmark].filter(Boolean).join(' ')).includes(nq))
      .slice(0, 4)
      .map((p) => ({ key: `p-${p.id}`, title: p.address || p.landmark || propertyLabel(p), sub: 'объект', point: p.location!, approximate: p.locationPrecision === 'approximate', propertyId: p.id as string | undefined }));
    return [...props, ...places];
  }, [query, properties, city.id]);

  const pickResult = (r: (typeof results)[number]) => {
    setQuery('');
    map.current?.send({ type: 'flyTo', lat: r.point.lat, lng: r.point.lng, zoom: r.propertyId ? 17 : 15 });
    if (r.propertyId) {
      setSelectedId(r.propertyId);
      return;
    }
    if (dragId) {
      setLocation(dragId, r.point, true);
      toast(`Метка поставлена по ориентиру «${r.title}» — примерное расположение. Уточните перетаскиванием.`);
    } else {
      setDraft({ point: r.point, approximate: true, label: r.title });
    }
  };

  const selected = properties.find((p) => p.id === selectedId);
  const lastComment = selected
    ? selected.agentComment ||
      interactions
        .filter((i) => i.propertyId === selected.id && (i.kind === 'note' || i.kind === 'voice' || i.kind === 'feedback'))
        .sort((a, b) => b.at.localeCompare(a.at))[0]?.text
    : undefined;
  const unplaced = properties.filter((p) => !p.location);
  const activeFilterCount =
    filters.districtIds.length + filters.rooms.length + (filters.deal !== 'all' ? 1 : 0) + (filters.minUsd || filters.maxUsd ? 1 : 0) + (filters.statuses.join() !== DEFAULT_FILTERS.statuses.join() ? 1 : 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }} testID="map-screen">
      <LeafletMap ref={map} center={city.center} zoom={13} onEvent={onEvent} />

      {/* верхняя панель: поиск и фильтры */}
      <View style={{ position: 'absolute', top: insets.top + 8, left: 10, right: 60, gap: 6 }}>
        <Row gap={6}>
          <View style={{ flex: 1 }}>
            <Field testID="map-search" value={query} onChangeText={setQuery} placeholder={dragId ? 'Поставить метку по адресу или ориентиру' : 'Адрес, ориентир или район'} style={{ paddingVertical: 8 }} />
          </View>
          <Btn small kind={activeFilterCount ? 'primary' : 'secondary'} title={activeFilterCount ? `Фильтры · ${activeFilterCount}` : 'Фильтры'} onPress={() => setShowFilters((v) => !v)} testID="map-filters" style={{ backgroundColor: activeFilterCount ? C.primary : '#fff' }} />
        </Row>
        {results.length ? (
          <View style={{ backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: C.line }}>
            {results.map((r) => (
              <Pressable key={r.key} onPress={() => pickResult(r)} style={{ padding: 10, borderBottomWidth: 1, borderBottomColor: C.line }} testID={`map-result-${r.key}`}>
                <T>{r.title}</T>
                <T small faint>{r.sub}{r.approximate ? ' · примерное расположение' : ''}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
        {showFilters ? <FilterPanel filters={filters} setFilters={setFilters} cityId={city.id} onClose={() => setShowFilters(false)} /> : null}
        {dragId ? (
          <View style={{ backgroundColor: C.warnSoft, padding: 10, borderRadius: 12, gap: 6 }}>
            <T small style={{ color: C.warn }}>Режим размещения: перетащите оранжевую метку, нажмите и подержите в нужном месте или найдите адрес выше.</T>
            <Btn small title="Готово" onPress={() => setDragId(null)} testID="map-place-done" />
          </View>
        ) : !draft && !selected ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 }}>
            <T small sub>
              Объектов на карте: {visible.length}
              {unplaced.length ? ` · без точки: ${unplaced.length}` : ''} · нажмите и подержите, чтобы поставить точку
            </T>
          </View>
        ) : null}
      </View>

      {/* новая точка */}
      {draft ? (
        <BottomSheet>
          <T bold>{draft.label ? `Точка: ${draft.label}` : 'Новая точка'}</T>
          <T small sub>
            {draft.approximate ? 'Примерное расположение (по ориентиру). ' : ''}
            {nearestDistrict(draft.point, city.id) ? `Рядом: ${nearestDistrict(draft.point, city.id)!.name}. ` : ''}Метку можно перетащить.
          </T>
          <Row wrap>
            <Btn
              testID="draft-create-property"
              title="Создать объект здесь"
              onPress={() => {
                const d = draft;
                setDraft(null);
                router.push(`/property/edit?lat=${d.point.lat.toFixed(6)}&lng=${d.point.lng.toFixed(6)}&precision=${d.approximate ? 'approximate' : 'exact'}${d.label ? `&landmark=${encodeURIComponent(d.label)}` : ''}`);
              }}
            />
            {unplaced.length ? <Btn kind="secondary" title="Привязать объект без точки" onPress={() => setAttachOpen((v) => !v)} /> : null}
            <Btn kind="ghost" title="Отмена" onPress={() => setDraft(null)} />
          </Row>
          {attachOpen ? (
            <ScrollView style={{ maxHeight: 180 }}>
              {unplaced.map((p) => (
                <Pressable
                  key={p.id}
                  style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }}
                  onPress={() => {
                    setLocation(p.id, draft.point, draft.approximate);
                    setDraft(null);
                    setAttachOpen(false);
                    setSelectedId(p.id);
                    toast('Точка привязана к объекту');
                  }}
                >
                  <T>{propertyLabel(p)}</T>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </BottomSheet>
      ) : null}

      {/* карточка выбранного объекта */}
      {selected && !draft ? (
        <BottomSheet testID="map-card">
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T bold style={{ fontSize: 18, color: C.primaryDark }}>
                {selected.price ? formatMoney(selected.price, selected.currency) : 'Цена не указана'}
                {selected.dealType === 'rent' && selected.price ? ' / мес.' : ''}
              </T>
              {selected.price ? <T small faint>{conversionLine(selected.price, selected.currency, fx)}</T> : null}
            </View>
            <Pressable onPress={() => setSelectedId(null)} hitSlop={12} accessibilityLabel="Закрыть">
              <T sub style={{ fontSize: 20 }}>✕</T>
            </Pressable>
          </Row>
          <T bold>{[selected.rooms ? `${selected.rooms}-комн.` : selected.propertyType, selected.areaTotal ? `${selected.areaTotal} м²` : '', selected.floor ? `${selected.floor}${selected.floorsTotal ? `/${selected.floorsTotal}` : ''} эт.` : '', selected.series].filter(Boolean).join(' · ')}</T>
          <T small sub>{[districtName(selected.districtId), selected.address || selected.landmark].filter(Boolean).join(', ')}</T>
          {selected.locationPrecision === 'approximate' ? <Chip label="Примерное расположение" tone="warn" /> : null}
          {lastComment ? (
            <View style={{ backgroundColor: C.violetSoft, padding: 8, borderRadius: 10 }}>
              <T small style={{ color: C.violet }}>🔒 Мой комментарий: {lastComment}</T>
            </View>
          ) : null}
          <Row wrap>
            <Btn small icon="🎙" title="Заметка" onPress={() => router.push(`/voice?propertyId=${selected.id}`)} testID="map-card-voice" />
            <Btn small kind="secondary" icon="📅" title="Показ" onPress={() => router.push(`/showing/new?propertyId=${selected.id}`)} testID="map-card-showing" />
            {routeLinks(selected.location!).slice(0, 2).map((r) => (
              <Btn key={r.title} small kind="secondary" icon="🧭" title={r.title} onPress={() => openUrl(r.url)} />
            ))}
          </Row>
          <Row wrap>
            <Btn small kind="ghost" title="Открыть карточку" onPress={() => router.push(`/property/${selected.id}`)} testID="map-card-open" />
            <Btn small kind="ghost" title={dragId === selected.id ? 'Закончить перенос' : 'Переместить метку'} onPress={() => setDragId(dragId === selected.id ? null : selected.id)} />
            {selected.locationPrecision === 'approximate' ? (
              <Btn small kind="ghost" title="Отметить как точное" onPress={() => setLocation(selected.id, selected.location!, false)} />
            ) : (
              <Btn small kind="ghost" title="Отметить как примерное" onPress={() => setLocation(selected.id, selected.location!, true)} />
            )}
          </Row>
        </BottomSheet>
      ) : null}
    </View>
  );
}

function BottomSheet({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <View
      testID={testID}
      style={{
        position: 'absolute',
        left: 8,
        right: 8,
        bottom: 84, // над кнопкой микрофона
        backgroundColor: '#fff',
        borderRadius: 18,
        padding: 14,
        gap: 8,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 10,
        elevation: 8,
        maxHeight: '60%',
      }}
    >
      {children}
    </View>
  );
}

function FilterPanel({ filters, setFilters, cityId, onClose }: { filters: Filters; setFilters: (f: Filters) => void; cityId: string; onClose: () => void }) {
  const properties = useStore((s) => s.properties);
  const used = new Set(properties.map((p) => p.districtId).filter(Boolean));
  const districts = districtsOfCity(cityId).filter((d) => used.has(d.id));
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 14, padding: 12, gap: 8, borderWidth: 1, borderColor: C.line }} testID="filter-panel">
      <T small bold>Тип сделки</T>
      <Row wrap gap={6}>
        {(['all', 'sale', 'rent'] as const).map((v) => (
          <Chip key={v} label={v === 'all' ? 'Все' : v === 'sale' ? 'Продажа' : 'Аренда'} active={filters.deal === v} onPress={() => setFilters({ ...filters, deal: v })} />
        ))}
      </Row>
      <T small bold>Комнаты</T>
      <Row wrap gap={6}>
        {[1, 2, 3, 4].map((r) => (
          <Chip key={r} label={r === 4 ? '4+' : String(r)} active={filters.rooms.includes(r)} onPress={() => setFilters({ ...filters, rooms: toggle(filters.rooms, r) })} />
        ))}
      </Row>
      <T small bold>Цена, $</T>
      <Row gap={6}>
        <View style={{ flex: 1 }}>
          <Field keyboardType="numeric" placeholder="от" value={filters.minUsd ? String(filters.minUsd) : ''} onChangeText={(t) => setFilters({ ...filters, minUsd: Number(t.replace(/\D/g, '')) || undefined })} style={{ paddingVertical: 6 }} />
        </View>
        <View style={{ flex: 1 }}>
          <Field keyboardType="numeric" placeholder="до" value={filters.maxUsd ? String(filters.maxUsd) : ''} onChangeText={(t) => setFilters({ ...filters, maxUsd: Number(t.replace(/\D/g, '')) || undefined })} style={{ paddingVertical: 6 }} />
        </View>
      </Row>
      <T small faint>Цены в сомах пересчитываются по курсу из настроек.</T>
      <T small bold>Район</T>
      <Row wrap gap={6}>
        {districts.map((d) => (
          <Chip key={d.id} label={d.name} active={filters.districtIds.includes(d.id)} onPress={() => setFilters({ ...filters, districtIds: toggle(filters.districtIds, d.id) })} />
        ))}
      </Row>
      <T small bold>Статус</T>
      <Row wrap gap={6}>
        {ALL_STATUSES.map((s) => (
          <Chip key={s} label={s} active={filters.statuses.includes(s)} onPress={() => setFilters({ ...filters, statuses: toggle(filters.statuses, s) })} />
        ))}
      </Row>
      <Row>
        <Btn small kind="ghost" title="Сбросить" onPress={() => setFilters(DEFAULT_FILTERS)} />
        <Btn small title="Показать" onPress={onClose} />
      </Row>
    </View>
  );
}
