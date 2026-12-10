// Справочник городов, районов и ориентиров. Новый город добавляется сюда
// (или в таблицы cities/districts/landmarks на сервере) без изменения кода экранов.
// Координаты районов и ориентиров примерные: агент уточняет метку перетаскиванием.

import type { City, District, Landmark, LatLng } from './types';

export const CITIES: City[] = [
  { id: 'bishkek', name: 'Бишкек', tz: 'Asia/Bishkek', utcOffsetMinutes: 360, center: { lat: 42.8746, lng: 74.6037 }, enabled: true },
  { id: 'osh', name: 'Ош', tz: 'Asia/Bishkek', utcOffsetMinutes: 360, center: { lat: 40.5283, lng: 72.7985 }, enabled: false },
  { id: 'karakol', name: 'Каракол', tz: 'Asia/Bishkek', utcOffsetMinutes: 360, center: { lat: 42.4907, lng: 78.3936 }, enabled: false },
  { id: 'cholpon-ata', name: 'Чолпон-Ата', tz: 'Asia/Bishkek', utcOffsetMinutes: 360, center: { lat: 42.6496, lng: 77.0821 }, enabled: false },
];

const d = (
  id: string,
  name: string,
  kind: District['kind'],
  lat: number,
  lng: number,
  aliases: string[] = [],
): District => ({ id, cityId: 'bishkek', name, kind, aliases, center: { lat, lng } });

export const DISTRICTS: District[] = [
  d('asanbai', 'Асанбай', 'мкр', 42.8175, 74.626, ['асанбай', 'асанбае', 'асанбая']),
  d('dzhal', 'Джал', 'мкр', 42.8285, 74.573, ['джал', 'жал', 'джале', 'джала', 'верхний джал', 'нижний джал']),
  d('vostok5', 'Восток-5', 'мкр', 42.84, 74.652, ['восток-5', 'восток 5', 'востоке-5', 'востоке 5', 'восток5']),
  d('mkr12', '12 мкр', 'мкр', 42.8365, 74.622, ['12 мкр', '12 микрорайон', '12-й микрорайон', '12 микрорайоне', '12-м микрорайоне', 'двенадцатый', 'двенадцатом']),
  d('mkr11', '11 мкр', 'мкр', 42.838, 74.63, ['11 мкр', '11 микрорайон', '11 микрорайоне', 'одиннадцатом']),
  d('mkr10', '10 мкр', 'мкр', 42.842, 74.633, ['10 мкр', '10 микрорайон', '10 микрорайоне', 'десятом']),
  d('mkr7', '7 мкр', 'мкр', 42.844, 74.6, ['7 мкр', '7 микрорайон', '7 микрорайоне', 'седьмом']),
  d('mkr6', '6 мкр', 'мкр', 42.847, 74.588, ['6 мкр', '6 микрорайон', '6 микрорайоне', 'шестом']),
  d('tunguch', 'Тунгуч', 'мкр', 42.845, 74.636, ['тунгуч', 'тунгуче']),
  d('alamedin1', 'Аламедин-1', 'мкр', 42.853, 74.646, ['аламедин-1', 'аламедин 1', 'аламедине']),
  d('kokzhar', 'Кок-Жар', 'мкр', 42.823, 74.607, ['кок-жар', 'кокжар', 'кок жар', 'кок-жаре']),
  d('magistral', 'Магистраль', 'мкр', 42.8195, 74.6, ['магистраль', 'магистрали']),
  d('yug2', 'Юг-2', 'мкр', 42.848, 74.611, ['юг-2', 'юг 2', 'юге-2']),
  d('center', 'Центр', 'часть города', 42.8746, 74.6037, ['центр', 'центре', 'центра']),
  d('golden', 'Золотой квадрат', 'часть города', 42.871, 74.606, ['золотой квадрат', 'золотом квадрате', 'золотого квадрата']),
  d('filarmonia', 'Филармония', 'часть города', 42.8765, 74.5905, ['филармония', 'филармонии', 'филармонию']),
  d('vefa', 'Вефа', 'часть города', 42.8575, 74.609, ['вефа', 'вефы']),
  d('politeh', 'Политех', 'часть города', 42.8465, 74.5866, ['политех', 'политеха', 'политехе']),
  d('kara-zhygach', 'Карагачевая роща', 'часть города', 42.9, 74.63, ['карагачевая роща', 'карагачевой роще', 'карагачевая']),
  d('ak-orgo', 'Ак-Орго', 'жилмассив', 42.9, 74.56, ['ак-орго', 'ак орго']),
  d('kyzyl-asker', 'Кызыл-Аскер', 'часть города', 42.86, 74.56, ['кызыл-аскер', 'кызыл аскер']),
  d('leninsky', 'Ленинский район', 'район', 42.855, 74.575, ['ленинский', 'ленинском']),
  d('oktyabrsky', 'Октябрьский район', 'район', 42.835, 74.62, ['октябрьский', 'октябрьском']),
  d('pervomaisky', 'Первомайский район', 'район', 42.88, 74.59, ['первомайский', 'первомайском']),
  d('sverdlovsky', 'Свердловский район', 'район', 42.87, 74.64, ['свердловский', 'свердловском']),
];

const l = (id: string, name: string, lat: number, lng: number, aliases: string[], districtId?: string): Landmark => ({
  id,
  cityId: 'bishkek',
  name,
  aliases,
  center: { lat, lng },
  districtId,
});

export const LANDMARKS: Landmark[] = [
  l('tsum', 'ЦУМ', 42.8763, 74.6145, ['цум', 'цума', 'айчурек'], 'center'),
  l('osh-bazaar', 'Ошский базар', 42.8745, 74.576, ['ошский базар', 'ошского базара', 'ошский', 'ош базар'], 'filarmonia'),
  l('ala-too', 'Площадь Ала-Тоо', 42.8765, 74.6037, ['ала-тоо', 'площадь ала-тоо', 'ала тоо'], 'center'),
  l('filarmonia-l', 'Филармония', 42.8775, 74.5885, ['филармония', 'филармонии'], 'filarmonia'),
  l('bishkek-park', 'ТРЦ Бишкек Парк', 42.8752, 74.5903, ['бишкек парк', 'бишкек парка'], 'filarmonia'),
  l('vefa-l', 'ТЦ Вефа', 42.8575, 74.609, ['вефа', 'вефы', 'вефа центр'], 'vefa'),
  l('politeh-l', 'КГТУ (Политех)', 42.8465, 74.5866, ['политех', 'кгту'], 'politeh'),
  l('orto-sai', 'Орто-Сайский рынок', 42.8215, 74.6155, ['орто-сай', 'орто-сайский', 'орто сай', 'ортосай'], 'kokzhar'),
  l('alamedin-bazaar', 'Аламединский рынок', 42.88, 74.64, ['аламединский рынок', 'аламединского рынка'], 'sverdlovsky'),
  l('mossovet', 'Моссовет', 42.8668, 74.6125, ['моссовет', 'моссовета'], 'golden'),
  l('botsad', 'Ботанический сад', 42.853, 74.644, ['ботанический сад', 'ботсад', 'ботанического сада'], 'alamedin1'),
];

export function cityById(id: string): City | undefined {
  return CITIES.find((c) => c.id === id);
}

export function districtById(id?: string): District | undefined {
  if (!id) return undefined;
  return DISTRICTS.find((x) => x.id === id);
}

export function districtName(id?: string): string {
  return districtById(id)?.name ?? '';
}

export function districtsOfCity(cityId: string): District[] {
  return DISTRICTS.filter((x) => x.cityId === cityId);
}

export const SERIES = [
  '104 серия',
  '104 улучшенная',
  '105 серия',
  '105 улучшенная',
  '106 серия',
  '106 улучшенная',
  '107 серия',
  '108 серия',
  'Хрущёвка',
  'Сталинка',
  'Малосемейка',
  'Индивидуальная планировка',
  'Элитка',
];

export const CONDITIONS = [
  'Евроремонт',
  'Хорошее',
  'Среднее',
  'Требует ремонта',
  'ПСО (под самоотделку)',
  'Черновая отделка',
  'Свободная планировка',
];

/** Нормализация для сравнения названий: нижний регистр, ё→е, без лишних знаков. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'.,:;!?()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface PlaceMatch {
  kind: 'district' | 'landmark';
  id: string;
  name: string;
  center: LatLng;
  districtId?: string;
  approximate: true;
}

/** Ищет район или ориентир в справочнике (без сети). Возвращает лучшие совпадения. */
export function searchPlaces(query: string, cityId = 'bishkek'): PlaceMatch[] {
  const q = norm(query);
  if (!q) return [];
  const res: { m: PlaceMatch; score: number }[] = [];
  for (const x of LANDMARKS.filter((x) => x.cityId === cityId)) {
    const names = [x.name, ...x.aliases].map(norm);
    const score = Math.max(...names.map((n) => (n === q ? 3 : n.startsWith(q) || q.includes(n) ? 2 : n.includes(q) ? 1 : 0)));
    if (score > 0) res.push({ m: { kind: 'landmark', id: x.id, name: x.name, center: x.center, districtId: x.districtId, approximate: true }, score: score + 0.5 });
  }
  for (const x of DISTRICTS.filter((x) => x.cityId === cityId)) {
    const names = [x.name, ...x.aliases].map(norm);
    const score = Math.max(...names.map((n) => (n === q ? 3 : n.startsWith(q) || q.includes(n) ? 2 : n.includes(q) ? 1 : 0)));
    if (score > 0) res.push({ m: { kind: 'district', id: x.id, name: x.name, center: x.center, districtId: x.id, approximate: true }, score });
  }
  return res.sort((a, b) => b.score - a.score).map((r) => r.m).slice(0, 6);
}

/** Ближайший район к точке (для подсказки после долгого нажатия на карте). */
export function nearestDistrict(p: LatLng, cityId = 'bishkek'): District | undefined {
  let best: District | undefined;
  let bestD = Infinity;
  for (const x of DISTRICTS) {
    if (x.cityId !== cityId || x.kind === 'район') continue;
    const dd = distanceKm(p, x.center);
    if (dd < bestD) {
      bestD = dd;
      best = x;
    }
  }
  return bestD < 3 ? best : undefined;
}

export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Ссылки на маршрут. Агент сам выбирает приложение. */
export function routeLinks(p: LatLng): { title: string; url: string }[] {
  return [
    { title: '2ГИС', url: `https://2gis.kg/bishkek/routeSearch/rsType/car/to/${p.lng},${p.lat}` },
    { title: 'Google Карты', url: `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` },
    { title: 'Яндекс Карты', url: `https://yandex.ru/maps/?rtext=~${p.lat},${p.lng}&rtt=auto` },
  ];
}
