// Создание и изменение объекта. Обязательных полей нет, кроме типа сделки:
// всё неизвестное остаётся пустым и не попадает в объявления.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { CONDITIONS, SERIES, districtName, districtsOfCity, nearestDistrict, norm } from '@/domain/geo';
import { clientTitle } from '@/domain/ops';
import { uuid } from '@/domain/id';
import type { Currency, DealType, LatLng, Property, PropertyStatus, PropertyType } from '@/domain/types';
import { useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Field, H2, Row, Screen, Segmented, T } from '@/ui/kit';
import { toast } from '@/ui/toast';

const TYPES: PropertyType[] = ['квартира', 'дом', 'участок', 'коммерция', 'комната'];
const STATUSES: PropertyStatus[] = ['черновик', 'в работе', 'задаток', 'продан', 'сдан', 'снят'];

const numOrUndef = (s: string) => {
  const t = s.replace(/\s/g, '').replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const str = (n?: number) => (n == null ? '' : String(n));

export default function PropertyEdit() {
  const params = useLocalSearchParams<{ id?: string; lat?: string; lng?: string; precision?: string; landmark?: string; ownerId?: string }>();
  const existing = useStore((s) => s.properties.find((p) => p.id === params.id));
  const clients = useStore((s) => s.clients);
  const complexes = useStore((s) => s.complexes);
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.update);
  const initialLoc: LatLng | undefined = params.lat && params.lng ? { lat: Number(params.lat), lng: Number(params.lng) } : existing?.location;
  const suggested = initialLoc && !existing ? nearestDistrict(initialLoc, settings.cityId) : undefined;

  const [dealType, setDealType] = useState<DealType>(existing?.dealType ?? 'sale');
  const [type, setType] = useState<PropertyType>(existing?.propertyType ?? 'квартира');
  const [districtId, setDistrictId] = useState<string | undefined>(existing?.districtId ?? suggested?.id);
  const [address, setAddress] = useState(existing?.address ?? '');
  const [landmark, setLandmark] = useState(existing?.landmark ?? params.landmark ?? '');
  const [microdistrict, setMicro] = useState(existing?.microdistrict ?? '');
  const [rooms, setRooms] = useState(str(existing?.rooms));
  const [area, setArea] = useState(str(existing?.areaTotal));
  const [kitchen, setKitchen] = useState(str(existing?.areaKitchen));
  const [floor, setFloor] = useState(str(existing?.floor));
  const [floors, setFloors] = useState(str(existing?.floorsTotal));
  const [series, setSeries] = useState(existing?.series);
  const [complexId, setComplexId] = useState(existing?.complexId);
  const [condition, setCondition] = useState(existing?.condition);
  const [price, setPrice] = useState(str(existing?.price));
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? (dealType === 'rent' ? 'KGS' : 'USD'));
  const [ownerId, setOwnerId] = useState(existing?.ownerClientId ?? params.ownerId);
  const [ownerQuery, setOwnerQuery] = useState('');
  const [access, setAccess] = useState(existing?.accessContact ?? '');
  const [status, setStatus] = useState<PropertyStatus>(existing?.status ?? 'в работе');
  const [agentComment, setAgentComment] = useState(existing?.agentComment ?? '');
  const [clientText, setClientText] = useState(existing?.clientText ?? '');
  const [precision, setPrecision] = useState<'exact' | 'approximate'>((params.precision as 'exact' | 'approximate') ?? existing?.locationPrecision ?? 'exact');
  const [showAllDistricts, setShowAllDistricts] = useState(false);

  const districts = districtsOfCity(settings.cityId).filter((d) => d.kind !== 'район');
  const shownDistricts = showAllDistricts ? districts : districts.slice(0, 12);
  const owner = clients.find((c) => c.id === ownerId);
  const ownerMatches = useMemo(() => {
    const q = norm(ownerQuery);
    if (q.length < 2) return [];
    return clients.filter((c) => norm(c.name).includes(q) || c.phones.some((p) => p.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '—'))).slice(0, 5);
  }, [ownerQuery, clients]);

  const save = () => {
    const now = new Date().toISOString();
    const patch: Omit<Property, 'id' | 'createdAt' | 'photos' | 'documents' | 'cityId'> = {
      dealType,
      propertyType: type,
      districtId,
      microdistrict: microdistrict.trim() || undefined,
      address: address.trim() || undefined,
      landmark: landmark.trim() || undefined,
      location: initialLoc,
      locationPrecision: initialLoc ? precision : undefined,
      rooms: type === 'участок' ? undefined : numOrUndef(rooms),
      areaTotal: numOrUndef(area),
      areaKitchen: numOrUndef(kitchen),
      floor: numOrUndef(floor),
      floorsTotal: numOrUndef(floors),
      series,
      complexId,
      condition,
      price: numOrUndef(price),
      currency: numOrUndef(price) ? currency : undefined,
      ownerClientId: ownerId,
      accessContact: access.trim() || undefined,
      status,
      agentComment: agentComment.trim() || undefined,
      clientText: clientText.trim() || undefined,
      updatedAt: now,
    };
    let id = existing?.id;
    if (existing) {
      update((s) => ({ ...s, properties: s.properties.map((p) => (p.id === existing.id ? { ...p, ...patch } : p)) }));
    } else {
      id = uuid();
      const p: Property = { ...patch, id, cityId: settings.cityId, photos: [], documents: [], createdAt: now };
      update((s) => ({
        ...s,
        properties: [p, ...s.properties],
        links: ownerId ? [...s.links, { id: uuid(), clientId: ownerId, propertyId: id!, relation: 'owner', createdAt: now }] : s.links,
      }));
    }
    toast(existing ? 'Объект сохранён' : 'Объект добавлен');
    router.replace(`/property/${id}`);
  };

  return (
    <Screen testID="property-form">
      <Stack.Screen options={{ title: existing ? 'Изменить объект' : 'Новый объект' }} />
      {initialLoc ? (
        <Banner
          tone={precision === 'approximate' ? 'warn' : 'info'}
          text={`Точка на карте: ${initialLoc.lat.toFixed(5)}, ${initialLoc.lng.toFixed(5)}${suggested ? ` · рядом ${suggested.name}` : ''}. ${precision === 'approximate' ? 'Примерное расположение.' : ''}`}
          action={
            <Row>
              <Chip label="Точное" active={precision === 'exact'} onPress={() => setPrecision('exact')} />
              <Chip label="Примерное" active={precision === 'approximate'} onPress={() => setPrecision('approximate')} />
            </Row>
          }
        />
      ) : (
        <Banner text="Точку на карте можно поставить после сохранения — кнопкой «Указать на карте» в карточке." />
      )}

      <Segmented
        value={dealType}
        onChange={(v) => {
          setDealType(v);
          if (!price) setCurrency(v === 'rent' ? 'KGS' : 'USD');
        }}
        options={[
          { value: 'sale', label: 'Продажа' },
          { value: 'rent', label: 'Аренда' },
        ]}
      />
      <Row wrap gap={6}>
        {TYPES.map((t) => (
          <Chip key={t} label={t} active={type === t} onPress={() => setType(t)} />
        ))}
      </Row>

      <H2>Где</H2>
      <Row wrap gap={6}>
        {shownDistricts.map((d) => (
          <Chip key={d.id} label={d.name} active={districtId === d.id} onPress={() => setDistrictId(districtId === d.id ? undefined : d.id)} testID={`district-${d.id}`} />
        ))}
        {!showAllDistricts && districts.length > 12 ? <Chip label="ещё…" onPress={() => setShowAllDistricts(true)} /> : null}
      </Row>
      {districtId && !shownDistricts.some((d) => d.id === districtId) ? <T small>Район: {districtName(districtId)}</T> : null}
      <Field label="Адрес" value={address} onChangeText={setAddress} placeholder="ул. Ахунбаева, 98, кв. 12" testID="prop-address" />
      <Field label="Ориентир" value={landmark} onChangeText={setLandmark} placeholder="за ЦУМом, напротив школы №…" />
      <Field label="Микрорайон / жилмассив (если нужно уточнить)" value={microdistrict} onChangeText={setMicro} />

      <H2>Параметры</H2>
      <Row gap={6}>
        <View style={{ flex: 1 }}>
          <Field label="Комнат" keyboardType="numeric" value={rooms} onChangeText={setRooms} testID="prop-rooms" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Площадь, м²" keyboardType="decimal-pad" value={area} onChangeText={setArea} testID="prop-area" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Кухня, м²" keyboardType="decimal-pad" value={kitchen} onChangeText={setKitchen} />
        </View>
      </Row>
      <Row gap={6}>
        <View style={{ flex: 1 }}>
          <Field label="Этаж" keyboardType="numeric" value={floor} onChangeText={setFloor} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Этажей в доме" keyboardType="numeric" value={floors} onChangeText={setFloors} />
        </View>
      </Row>
      <T small sub>Серия</T>
      <Row wrap gap={6}>
        {SERIES.map((s) => (
          <Chip key={s} label={s} active={series === s} onPress={() => setSeries(series === s ? undefined : s)} />
        ))}
      </Row>
      {complexes.length ? (
        <>
          <T small sub>Жилой комплекс</T>
          <Row wrap gap={6}>
            {complexes.map((c) => (
              <Chip key={c.id} label={c.name} active={complexId === c.id} onPress={() => setComplexId(complexId === c.id ? undefined : c.id)} />
            ))}
          </Row>
        </>
      ) : null}
      <T small sub>Состояние</T>
      <Row wrap gap={6}>
        {CONDITIONS.map((c) => (
          <Chip key={c} label={c} active={condition === c} onPress={() => setCondition(condition === c ? undefined : c)} />
        ))}
      </Row>

      <H2>Цена</H2>
      <Row gap={6}>
        <View style={{ flex: 2 }}>
          <Field keyboardType="numeric" value={price} onChangeText={setPrice} placeholder={dealType === 'rent' ? 'в месяц' : 'цена'} testID="prop-price" />
        </View>
        <Row gap={6} style={{ flex: 1 }}>
          <Chip label="$" active={currency === 'USD'} onPress={() => setCurrency('USD')} />
          <Chip label="сом" active={currency === 'KGS'} onPress={() => setCurrency('KGS')} />
        </Row>
      </Row>

      <H2>Собственник и доступ</H2>
      {owner ? (
        <Row>
          <T bold style={{ flex: 1 }}>{clientTitle(owner)}</T>
          <Btn small kind="ghost" title="Убрать" onPress={() => setOwnerId(undefined)} />
        </Row>
      ) : (
        <>
          <Field value={ownerQuery} onChangeText={setOwnerQuery} placeholder="Найти собственника среди клиентов" />
          {ownerMatches.map((c) => (
            <Chip key={c.id} label={clientTitle(c)} onPress={() => { setOwnerId(c.id); setOwnerQuery(''); }} />
          ))}
        </>
      )}
      <Field label="Кто открывает / ключи" value={access} onChangeText={setAccess} placeholder="соседка Нургуль, +996…" />

      <H2>Статус</H2>
      <Row wrap gap={6}>
        {STATUSES.map((s) => (
          <Chip key={s} label={s} active={status === s} onPress={() => setStatus(s)} />
        ))}
      </Row>

      <Card style={{ backgroundColor: C.violetSoft }}>
        <Field label="🔒 Мой комментарий (видите только вы)" value={agentComment} onChangeText={setAgentComment} multiline placeholder="торг, мотивация собственника, нюансы" testID="prop-agent-comment" />
      </Card>
      <Field label="Текст для клиента" value={clientText} onChangeText={setClientText} multiline placeholder="что показать клиенту: только проверенные факты" />
      <Btn title={existing ? 'Сохранить' : 'Добавить объект'} onPress={save} testID="prop-save" />
    </Screen>
  );
}
