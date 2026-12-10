// Тестовые данные по Бишкеку — только для модульных и сквозных проверок, в приложение не попадают.
// Имена людей, ЖК и застройщиков вымышлены; телефоны — заведомо несуществующие.
// Записи помечены isDemo: так проверяется, что помеченные записи не уходят на сервер и не напоминают.
// Для сквозных проверок e2e/write-fixture.ts снимает пометку — данные ведут себя как реальные.
// Даты считаются от переданного момента.

import type {
  Client,
  ClientRequest,
  ClosedDeal,
  Complex,
  Deal,
  DealDocument,
  Developer,
  Interaction,
  Listing,
  ListingSnapshot,
  MarketListing,
  Property,
  PropertyLink,
  Showing,
  Task,
} from '../../src/domain/types';
import { DISTRICTS } from '../../src/domain/geo';
import { addDays, atLocal, localDate, toLocal } from '../../src/domain/time';
import { DEFAULT_SETTINGS, type DataState } from '../../src/domain/state';

const SAMPLE_RATE = 87.5;

export function buildSampleData(now: Date = new Date()): DataState {
  const today = localDate(now);
  const iso = (date: string, h: number, m = 0) => atLocal(date, h, m).toISOString();
  const created = iso(addDays(today, -20), 10);
  const at = (p: Partial<Client> & Pick<Client, 'id' | 'name'>): Client => ({
    phones: [],
    roles: [],
    createdAt: created,
    updatedAt: created,
    isDemo: true,
    ...p,
  });

  const clients: Client[] = [
    at({ id: 'c-aizhan-t', name: 'Айжан Токтосунова', phones: ['+996 555 010 101'], whatsapp: '+996555010101', roles: ['покупатель'], gender: 'f', language: 'ru', source: 'House.kg' }),
    at({ id: 'c-aizhan-m', name: 'Айжан Мамбетова', phones: ['+996 700 020 202'], roles: ['арендатор'], gender: 'f', language: 'ky', source: 'Instagram' }),
    at({ id: 'c-nurlan', name: 'Нурлан Абдыкадыров', phones: ['+996 770 030 303'], whatsapp: '+996770030303', roles: ['покупатель'], gender: 'm', source: 'Рекомендация' }),
    at({ id: 'c-bakyt', name: 'Бакыт Осмонов', phones: ['+996 555 040 404'], telegram: 'bakyt_demo', roles: ['продавец', 'покупатель'], gender: 'm', notes: 'Продаёт свою трёшку в Восток-5, на эти деньги плюс накопления покупает квартиру в центре.' }),
    at({ id: 'c-asel', name: 'Асель Жумабекова', phones: ['+996 700 050 505'], whatsapp: '+996700050505', roles: ['собственник'], gender: 'f' }),
    at({ id: 'c-erlan', name: 'Эрлан Сыдыков', phones: ['+996 555 060 606'], roles: ['собственник'], gender: 'm' }),
    at({ id: 'c-cholpon', name: 'Чолпон Исаева', phones: ['+996 770 070 707'], whatsapp: '+996770070707', roles: ['покупатель'], gender: 'f' }),
    at({ id: 'c-azamat', name: 'Азамат Касымов', phones: ['+996 500 080 808'], roles: ['инвестор'], gender: 'm' }),
    at({ id: 'c-gulnara', name: 'Гульнара Бейшеналиева', phones: ['+996 555 090 909'], roles: ['собственник', 'продавец'], gender: 'f' }),
  ];

  const rq = (p: Partial<ClientRequest> & Pick<ClientRequest, 'id' | 'clientId' | 'kind'>): ClientRequest => ({
    propertyTypes: ['квартира'],
    rooms: [],
    currency: 'USD',
    districtIds: [],
    status: 'active',
    updatedAt: created,
    isDemo: true,
    ...p,
  });

  const requests: ClientRequest[] = [
    rq({ id: 'r-aizhan-buy', clientId: 'c-aizhan-t', kind: 'buy', rooms: [2], budgetMax: 80000, districtIds: ['asanbai', 'mkr12'], notes: 'Нужна парковка, не первый этаж' }),
    rq({ id: 'r-aizhanm-rent', clientId: 'c-aizhan-m', kind: 'rent', rooms: [1], budgetMax: 35000, currency: 'KGS', districtIds: ['center', 'golden'] }),
    rq({ id: 'r-nurlan-buy', clientId: 'c-nurlan', kind: 'buy', rooms: [3], budgetMax: 120000, districtIds: ['dzhal', 'kokzhar'] }),
    rq({ id: 'r-bakyt-sell', clientId: 'c-bakyt', kind: 'sell', rooms: [3], propertyId: 'p-vostok', districtIds: ['vostok5'] }),
    rq({ id: 'r-bakyt-buy', clientId: 'c-bakyt', kind: 'buy', rooms: [2, 3], budgetMin: 100000, budgetMax: 170000, districtIds: ['golden', 'center'] }),
    rq({ id: 'r-cholpon-buy', clientId: 'c-cholpon', kind: 'buy', rooms: [1], budgetMax: 55000, districtIds: ['mkr12', 'asanbai', 'vostok5'] }),
    rq({ id: 'r-azamat-buy', clientId: 'c-azamat', kind: 'buy', rooms: [1, 2], budgetMax: 70000, notes: 'Инвестиция: ПСО в строящемся ЖК' }),
  ];

  const dc = (id: string) => DISTRICTS.find((d) => d.id === id)!.center;
  const near = (id: string, dLat: number, dLng: number) => ({ lat: +(dc(id).lat + dLat).toFixed(5), lng: +(dc(id).lng + dLng).toFixed(5) });
  const pr = (p: Partial<Property> & Pick<Property, 'id'>): Property => ({
    dealType: 'sale',
    propertyType: 'квартира',
    cityId: 'bishkek',
    status: 'в работе',
    photos: [],
    documents: [],
    createdAt: created,
    updatedAt: created,
    isDemo: true,
    ...p,
  });

  const properties: Property[] = [
    pr({
      id: 'p-asanbai-82', districtId: 'asanbai', address: 'мкр Асанбай, ЖК «Пример-Асанбай», блок 2', landmark: 'за Орто-Сайским рынком, у школы',
      location: near('asanbai', 0.0012, -0.0021), locationPrecision: 'exact', rooms: 2, areaTotal: 64, areaKitchen: 9, floor: 7, floorsTotal: 12,
      series: 'Элитка', complexId: 'cx-akkaiyng', condition: 'Евроремонт', price: 82000, currency: 'USD', ownerClientId: 'c-asel',
      accessContact: 'Асель (собственник) · +996 700 050 505', agentComment: 'Собственник готов обсуждать цену после двух показов. Ключи у неё, предупреждать за 2 часа.',
      clientText: 'Двухкомнатная квартира 64 м² в ЖК «Пример-Асанбай», 7 этаж из 12, евроремонт.',
    }),
    pr({
      id: 'p-asanbai-78', districtId: 'asanbai', address: 'мкр Асанбай, д. 15', landmark: 'напротив остановки «Асанбай»',
      location: near('asanbai', -0.0015, 0.0028), locationPrecision: 'approximate', rooms: 2, areaTotal: 58, floor: 4, floorsTotal: 9,
      series: '106 улучшенная', condition: 'Среднее', price: 78000, currency: 'USD', agentComment: 'Точный дом уточнить у собственника.',
    }),
    pr({
      id: 'p-12mkr', districtId: 'mkr12', address: '12 мкр, д. 5', location: near('mkr12', 0.0008, 0.001), locationPrecision: 'exact',
      rooms: 2, areaTotal: 52, areaKitchen: 6, floor: 3, floorsTotal: 5, series: '105 серия', condition: 'Хорошее', price: 79000, currency: 'USD',
      ownerClientId: 'c-erlan', accessContact: 'Эрлан · +996 555 060 606', agentComment: 'Окна во двор, тихо. Балкон застеклён.',
    }),
    pr({
      id: 'p-golden', districtId: 'golden', address: 'ул. Токтогула, 89, кв. 41', landmark: 'рядом с Моссоветом', location: near('golden', -0.0007, 0.0011),
      locationPrecision: 'exact', rooms: 3, areaTotal: 96, areaKitchen: 14, floor: 5, floorsTotal: 9, series: 'Элитка', condition: 'Евроремонт',
      price: 165000, currency: 'USD', ownerClientId: 'c-gulnara', accessContact: 'Гульнара · +996 555 090 909', status: 'задаток',
    }),
    pr({
      id: 'p-vostok', districtId: 'vostok5', address: 'мкр Восток-5, д. 8', location: near('vostok5', 0.0009, -0.0012), locationPrecision: 'exact',
      rooms: 3, areaTotal: 68, floor: 2, floorsTotal: 5, series: '105 серия', condition: 'Требует ремонта', price: 74000, currency: 'USD',
      ownerClientId: 'c-bakyt', agentComment: 'Объявление на Lalafo снято собственником, нужно решить, публиковать ли снова.',
    }),
    pr({
      id: 'p-tsum-rent', dealType: 'rent', districtId: 'center', landmark: 'за ЦУМом, двор со стороны ул. Шопокова', location: { lat: 42.8755, lng: 74.6152 },
      locationPrecision: 'approximate', rooms: 1, areaTotal: 42, floor: 3, floorsTotal: 4, series: 'Сталинка', condition: 'Хорошее', price: 35000, currency: 'KGS',
      agentComment: 'Собственник сдаёт на срок от года, без животных.',
    }),
    pr({ id: 'p-kokzhar-house', propertyType: 'дом', districtId: 'kokzhar', landmark: 'Кок-Жар, ближе к Южной магистрали', areaTotal: 160, price: 145000, currency: 'USD', status: 'черновик' }),
    pr({
      id: 'p-dzhal-pso', districtId: 'dzhal', address: 'мкр Джал, ЖК «Пример-Джал», 4 блок', location: near('dzhal', 0.0011, 0.0016), locationPrecision: 'approximate',
      rooms: 3, areaTotal: 85, floor: 6, floorsTotal: 12, series: 'Элитка', complexId: 'cx-toolor', condition: 'ПСО (под самоотделку)', price: 98000, currency: 'USD',
    }),
  ];

  const links: PropertyLink[] = [
    { id: 'l1', clientId: 'c-asel', propertyId: 'p-asanbai-82', relation: 'owner', createdAt: created, isDemo: true },
    { id: 'l2', clientId: 'c-erlan', propertyId: 'p-12mkr', relation: 'owner', createdAt: created, isDemo: true },
    { id: 'l3', clientId: 'c-gulnara', propertyId: 'p-golden', relation: 'owner', createdAt: created, isDemo: true },
    { id: 'l4', clientId: 'c-bakyt', propertyId: 'p-vostok', relation: 'owner', createdAt: created, isDemo: true },
    { id: 'l5', clientId: 'c-aizhan-t', propertyId: 'p-asanbai-82', relation: 'interested', createdAt: created, isDemo: true },
    { id: 'l6', clientId: 'c-aizhan-t', propertyId: 'p-12mkr', relation: 'shown', createdAt: iso(addDays(today, -5), 12), isDemo: true },
    { id: 'l7', clientId: 'c-bakyt', propertyId: 'p-golden', relation: 'interested', createdAt: created, isDemo: true },
    { id: 'l8', clientId: 'c-nurlan', propertyId: 'p-dzhal-pso', relation: 'offered', createdAt: created, isDemo: true },
  ];

  const sh = (p: Omit<Showing, 'createdAt' | 'isDemo'>): Showing => ({ createdAt: created, isDemo: true, ...p });
  const showings: Showing[] = [
    sh({ id: 's-aizhan-today', clientId: 'c-aizhan-t', propertyId: 'p-asanbai-82', startsAt: iso(today, 16, 0), endsAt: iso(today, 16, 40), meetingPoint: 'У шлагбаума ЖК «Пример-Асанбай», со стороны ул. Токомбаева', accessContact: 'Асель · +996 700 050 505', status: 'planned' }),
    sh({ id: 's-bakyt-yesterday', clientId: 'c-bakyt', propertyId: 'p-golden', startsAt: iso(addDays(today, -1), 17, 0), endsAt: iso(addDays(today, -1), 17, 45), meetingPoint: 'У подъезда, ул. Токтогула, 89', accessContact: 'Гульнара · +996 555 090 909', status: 'planned' }),
    sh({ id: 's-nurlan-tomorrow', clientId: 'c-nurlan', propertyId: 'p-dzhal-pso', startsAt: iso(addDays(today, 1), 11, 0), endsAt: iso(addDays(today, 1), 11, 45), meetingPoint: 'Офис продаж ЖК «Пример-Джал»', status: 'planned' }),
    sh({ id: 's-aizhan-12', clientId: 'c-aizhan-t', propertyId: 'p-12mkr', startsAt: iso(addDays(today, -5), 12, 0), endsAt: iso(addDays(today, -5), 12, 30), status: 'done', outcome: 'rejected', outcomeReason: 'Пятиэтажка без лифта, хочет дом новее' }),
  ];

  const tk = (p: Omit<Task, 'createdAt' | 'isDemo'>): Task => ({ createdAt: created, isDemo: true, ...p });
  const tasks: Task[] = [
    tk({ id: 't-nurlan-call', title: 'Позвонить Нурлану: обсудить вариант в ЖК «Пример-Джал»', kind: 'call', due: { kind: 'exact', at: iso(addDays(today, -1), 11, 0) }, status: 'open', origin: 'agent_promise', clientId: 'c-nurlan', propertyId: 'p-dzhal-pso' }),
    tk({ id: 't-cholpon-call', title: 'Перезвонить Чолпон: подобрать 1-комн. до 55 000 $', kind: 'call', due: { kind: 'window', start: iso(today, 17, 0), end: iso(today, 20, 0) }, status: 'open', origin: 'agent_promise', clientId: 'c-cholpon' }),
    tk({ id: 't-golden-doc', title: 'Получить справку об отсутствии обременений по Токтогула, 89', kind: 'document', due: { kind: 'date', date: today }, status: 'open', origin: 'manual', propertyId: 'p-golden', dealId: 'd-golden' }),
    tk({ id: 't-azamat-sugg', title: 'Связаться с Азаматом: предложить ПСО в ЖК «Пример-Джал»', kind: 'followup', due: { kind: 'exact', at: iso(addDays(today, 1), 12, 0) }, status: 'suggested', origin: 'assistant_suggestion', clientId: 'c-azamat', propertyId: 'p-dzhal-pso', reason: 'Объект подходит под запрос «ПСО до 70 000 $» по цене за м², но дороже по общей сумме. Азамат не выходил на связь 9 дней.' }),
    tk({ id: 't-bakyt-dogovor', title: 'Отправить Бакыту проект договора задатка', kind: 'send', due: { kind: 'date', date: addDays(today, 3) }, status: 'open', origin: 'agent_promise', clientId: 'c-bakyt', propertyId: 'p-golden' }),
  ];

  const it = (p: Omit<Interaction, 'isDemo'>): Interaction => ({ isDemo: true, ...p });
  const interactions: Interaction[] = [
    it({ id: 'i1', kind: 'call', text: 'Первый звонок с House.kg. Ищет двушку в Асанбае или 12 мкр, до 80 000 $. Важно: парковка и не первый этаж.', clientId: 'c-aizhan-t', at: iso(addDays(today, -9), 14, 10) }),
    it({ id: 'i2', kind: 'showing', text: 'Показ: 2-комн., 12 мкр, 79 000 $', clientId: 'c-aizhan-t', propertyId: 'p-12mkr', showingId: 's-aizhan-12', at: iso(addDays(today, -5), 12, 30) }),
    it({ id: 'i3', kind: 'feedback', text: 'Не подошло: пятиэтажка без лифта, хочет дом новее. Про кухню сказала: «6 метров — тесно, нужна от 9 м²».', sentiment: 'disliked', clientId: 'c-aizhan-t', propertyId: 'p-12mkr', at: iso(addDays(today, -5), 12, 40) }),
    it({ id: 'i4', kind: 'message', text: 'Отправил в WhatsApp ссылку на квартиру в ЖК «Пример-Асанбай». Ответила: «Давайте посмотрим в четверг».', clientId: 'c-aizhan-t', propertyId: 'p-asanbai-82', at: iso(addDays(today, -2), 19, 5) }),
    it({ id: 'i5', kind: 'call', text: 'Хочет трёшку на Джале или Кок-Жаре до 120 000 $, рассматривает новостройки. Обещал перезвонить с вариантом.', clientId: 'c-nurlan', at: iso(addDays(today, -3), 10, 30) }),
    it({ id: 'i6', kind: 'note', text: 'Продаёт трёшку в Восток-5, параллельно ищет квартиру в центре. Готов на задаток после продажи своей.', clientId: 'c-bakyt', at: iso(addDays(today, -12), 16, 0) }),
    it({ id: 'i7', kind: 'note', text: 'Ключи у Асель, предупреждать за 2 часа. Готова обсуждать цену после двух показов.', clientId: 'c-asel', propertyId: 'p-asanbai-82', at: iso(addDays(today, -14), 11, 0) }),
    it({ id: 'i8', kind: 'call', text: 'Ищет однушку до 55 000 $. Просила перезвонить вечером, днём на работе.', clientId: 'c-cholpon', at: iso(addDays(today, -1), 13, 20) }),
    it({ id: 'i9', kind: 'note', text: 'Интересуется ПСО в строящихся ЖК как инвестицией, ориентир до 70 000 $.', clientId: 'c-azamat', at: iso(addDays(today, -9), 15, 0) }),
  ];

  // ── Публикации и замеры (накопительные счётчики) ───────────────────
  const listings: Listing[] = [
    { id: 'lst-hk-asanbai', propertyId: 'p-asanbai-82', platform: 'house_kg', url: undefined, externalId: 'демо-1001', title: '2-комн. кв., 64 м², Асанбай', price: 82000, currency: 'USD', status: 'active', publishedAt: addDays(today, -12), counterMode: 'cumulative', createdAt: created, isDemo: true },
    { id: 'lst-ll-asanbai', propertyId: 'p-asanbai-82', platform: 'lalafo', url: undefined, externalId: 'демо-2001', title: 'Продаю 2-комн., Асанбай, ЖК Пример-Асанбай', price: 82000, currency: 'USD', status: 'active', publishedAt: addDays(today, -10), counterMode: 'cumulative', createdAt: created, isDemo: true },
    { id: 'lst-hk-12mkr', propertyId: 'p-12mkr', platform: 'house_kg', externalId: 'демо-1002', title: '2-комн. кв., 52 м², 12 мкр', price: 79000, currency: 'USD', status: 'active', publishedAt: addDays(today, -25), counterMode: 'cumulative', createdAt: created, isDemo: true },
    { id: 'lst-ll-vostok', propertyId: 'p-vostok', platform: 'lalafo', externalId: 'демо-2002', title: '3-комн., Восток-5, 68 м²', price: 74000, currency: 'USD', status: 'removed', publishedAt: addDays(today, -30), counterMode: 'cumulative', createdAt: created, isDemo: true },
    { id: 'lst-hk-golden', propertyId: 'p-golden', platform: 'house_kg', externalId: 'демо-1003', title: '3-комн. кв., 96 м², Золотой квадрат', price: 165000, currency: 'USD', status: 'active', publishedAt: addDays(today, -40), counterMode: 'cumulative', createdAt: created, isDemo: true },
    { id: 'lst-hk-dzhal', propertyId: 'p-dzhal-pso', platform: 'house_kg', externalId: 'демо-1004', title: '3-комн. кв., 85 м², Джал, ПСО', price: 98000, currency: 'USD', status: 'active', publishedAt: addDays(today, -8), counterMode: 'cumulative', createdAt: created, isDemo: true },
  ];

  const snapshots: ListingSnapshot[] = [];
  const series = (
    listingId: string,
    days: number,
    start: { v: number; f: number; c: number },
    daily: (i: number) => { v: number; f: number; c: number } | 'skip' | 'removed',
    source: ListingSnapshot['source'] = 'import_csv',
  ) => {
    let v = start.v;
    let f = start.f;
    let c = start.c;
    for (let i = days; i >= 0; i--) {
      const date = addDays(today, -i);
      const step = i === days ? { v: 0, f: 0, c: 0 } : daily(i);
      if (step === 'skip') continue;
      if (step === 'removed') {
        snapshots.push({ id: `${listingId}-${date}`, listingId, date, takenAt: iso(date, 9, 5), source, status: 'removed', isDemo: true });
        continue;
      }
      v += step.v;
      f += step.f;
      c += step.c;
      snapshots.push({ id: `${listingId}-${date}`, listingId, date, takenAt: iso(date, 9, 5), source, status: 'ok', views: v, favorites: f, contacts: c, confirmedAt: iso(date, 9, 6), isDemo: true });
    }
  };
  // Асанбай House.kg: стабильный интерес, пропуск замера 4 дня назад, сегодня +46 и 1 обращение
  series('lst-hk-asanbai', 11, { v: 0, f: 0, c: 0 }, (i) =>
    i === 4 ? 'skip' : i === 0 ? { v: 46, f: 2, c: 1 } : { v: 28 + ((i * 7) % 15), f: i % 3 === 0 ? 1 : 0, c: i === 6 ? 1 : 0 },
  );
  // Асанбай Lalafo: меньше просмотров, вчера настоящий ноль
  series('lst-ll-asanbai', 9, { v: 0, f: 0, c: 0 }, (i) => (i === 1 ? { v: 0, f: 0, c: 0 } : { v: 9 + (i % 4) * 3, f: i === 3 ? 1 : 0, c: i === 0 ? 1 : 0 }), 'screenshot');
  // 12 мкр: просмотры падают, сегодня замера нет
  series('lst-hk-12mkr', 13, { v: 812, f: 14, c: 6 }, (i) => (i === 0 ? 'skip' : { v: Math.max(4, 22 - (13 - i) * 2), f: 0, c: 0 }));
  // Восток-5 Lalafo: снято два дня назад
  series('lst-ll-vostok', 10, { v: 455, f: 9, c: 4 }, (i) => (i <= 2 ? 'removed' : { v: 12, f: 0, c: i === 7 ? 1 : 0 }), 'screenshot');
  // Золотой квадрат: задаток, просмотры по инерции
  series('lst-hk-golden', 7, { v: 2310, f: 41, c: 17 }, () => ({ v: 15, f: 0, c: 0 }));
  // Джал ПСО: высокий интерес, обращений нет
  series('lst-hk-dzhal', 8, { v: 0, f: 0, c: 0 }, (i) => ({ v: 60 - i * 3, f: i % 2, c: 0 }));

  // ── Рынок для сравнения (демо-аналоги, ссылок нет) ─────────────────
  const mk = (
    id: string,
    platform: MarketListing['platform'],
    districtId: string,
    rooms: number,
    area: number,
    floor: number,
    floors: number,
    series_: string,
    condition: string,
    price: number,
    daysAgo: number,
    complexName?: string,
    extra: Partial<MarketListing> = {},
  ): MarketListing => ({
    id,
    platform,
    cityId: 'bishkek',
    districtId,
    complexName,
    series: series_,
    dealType: 'sale',
    propertyType: 'квартира',
    rooms,
    areaTotal: area,
    floor,
    floorsTotal: floors,
    condition,
    price,
    currency: 'USD',
    publishedAt: addDays(today, -daysAgo),
    seenAt: today,
    isDemo: true,
    ...extra,
  });

  const market: MarketListing[] = [
    // Асанбай, 2-комн., элитки
    mk('m1', 'house_kg', 'asanbai', 2, 62, 5, 12, 'Элитка', 'Евроремонт', 75500, 6, 'Пример-Асанбай'),
    mk('m2', 'house_kg', 'asanbai', 2, 66, 9, 12, 'Элитка', 'Евроремонт', 79000, 14, 'Пример-Асанбай'),
    mk('m3', 'lalafo', 'asanbai', 2, 66, 9, 12, 'Элитка', 'Евроремонт', 79000, 13, 'Пример-Асанбай'), // дубль m2
    mk('m4', 'house_kg', 'asanbai', 2, 63, 3, 12, 'Элитка', 'Евроремонт', 76000, 21, 'Пример-Асанбай'),
    mk('m5', 'house_kg', 'asanbai', 2, 60, 8, 14, 'Элитка', 'Хорошее', 73000, 9),
    mk('m6', 'lalafo', 'asanbai', 2, 68, 11, 16, 'Элитка', 'Евроремонт', 83000, 4),
    mk('m7', 'house_kg', 'asanbai', 2, 57, 2, 9, '106 улучшенная', 'Среднее', 69000, 30),
    mk('m8', 'house_kg', 'mkr12', 2, 64, 6, 10, 'Элитка', 'Евроремонт', 80000, 11),
    // 12 мкр, 2-комн., 105 серия
    mk('m9', 'house_kg', 'mkr12', 2, 50, 2, 5, '105 серия', 'Хорошее', 72000, 8),
    mk('m10', 'lalafo', 'mkr12', 2, 53, 4, 5, '105 серия', 'Хорошее', 74500, 17),
    mk('m11', 'house_kg', 'mkr11', 2, 52, 5, 5, '105 серия', 'Среднее', 68000, 25),
    mk('m12', 'house_kg', 'mkr12', 2, 51, 1, 5, '105 серия', 'Евроремонт', 76000, 5),
    // Золотой квадрат, 3-комн.
    mk('m13', 'house_kg', 'golden', 3, 98, 4, 10, 'Элитка', 'Евроремонт', 168000, 19),
    mk('m14', 'house_kg', 'golden', 3, 92, 7, 9, 'Элитка', 'Евроремонт', 155000, 33),
    mk('m15', 'lalafo', 'center', 3, 101, 6, 12, 'Элитка', 'Евроремонт', 172000, 12),
    mk('m16', 'house_kg', 'golden', 3, 88, 3, 5, 'Сталинка', 'Хорошее', 138000, 44),
    // Восток-5, 3-комн., 105 серия
    mk('m17', 'house_kg', 'vostok5', 3, 67, 3, 5, '105 серия', 'Среднее', 72000, 10),
    mk('m18', 'lalafo', 'vostok5', 3, 70, 4, 5, '105 серия', 'Требует ремонта', 69000, 22),
    mk('m19', 'house_kg', 'vostok5', 3, 66, 1, 5, '105 серия', 'Хорошее', 75000, 6),
    mk('m20', 'house_kg', 'alamedin1', 3, 69, 2, 5, '105 серия', 'Требует ремонта', 66000, 35),
    // Джал, 3-комн., новостройки ПСО
    mk('m21', 'house_kg', 'dzhal', 3, 84, 5, 12, 'Элитка', 'ПСО (под самоотделку)', 89000, 7, 'Пример-Джал'),
    mk('m22', 'house_kg', 'dzhal', 3, 88, 9, 12, 'Элитка', 'ПСО (под самоотделку)', 94000, 15, 'Пример-Джал'),
    mk('m23', 'lalafo', 'dzhal', 3, 82, 3, 10, 'Элитка', 'ПСО (под самоотделку)', 86000, 18),
    mk('m24', 'house_kg', 'dzhal', 3, 90, 7, 14, 'Элитка', 'Черновая отделка', 88000, 26),
    // аренда у ЦУМа
    mk('m25', 'house_kg', 'center', 1, 40, 2, 5, 'Хрущёвка', 'Хорошее', 32000, 3, undefined, { dealType: 'rent', currency: 'KGS' }),
    mk('m26', 'lalafo', 'center', 1, 45, 4, 9, 'Элитка', 'Евроремонт', 42000, 5, undefined, { dealType: 'rent', currency: 'KGS' }),
    mk('m27', 'house_kg', 'golden', 1, 38, 3, 4, 'Сталинка', 'Среднее', 30000, 9, undefined, { dealType: 'rent', currency: 'KGS' }),
  ];

  const closedDeals: ClosedDeal[] = [
    { id: 'cd1', districtId: 'asanbai', complexName: 'Пример-Асанбай', series: 'Элитка', rooms: 2, areaTotal: 62, condition: 'Евроремонт', price: 74500, currency: 'USD', closedAt: addDays(today, -58), verified: true, isDemo: true },
    { id: 'cd2', districtId: 'vostok5', series: '105 серия', rooms: 3, areaTotal: 68, condition: 'Среднее', price: 68000, currency: 'USD', closedAt: addDays(today, -95), verified: true, isDemo: true },
  ];

  const developers: Developer[] = [
    { id: 'dev-alatoo', name: 'Демо-застройщик «Пример»', phones: ['+996 312 000 001'], address: 'ул. Токомбаева, 21 (офис продаж)', notes: [{ value: 'Застройщик сдаёт дома с задержкой 2–3 месяца по опыту двух прошлых ЖК.', source: 'agent_note', updatedAt: addDays(today, -40) }], isDemo: true },
    { id: 'dev-toolor', name: 'Демо-застройщик «Образец»', phones: ['+996 312 000 002'], website: undefined, address: 'мкр Джал, офис продаж на объекте', notes: [], isDemo: true },
  ];
  const complexes: Complex[] = [
    {
      id: 'cx-akkaiyng', developerId: 'dev-alatoo', name: 'Пример-Асанбай', cityId: 'bishkek', districtId: 'asanbai', address: 'мкр Асанбай, ул. Токомбаева',
      declaredStage: { value: 'Сдан в эксплуатацию', source: 'developer', sourceTitle: 'сайт застройщика', updatedAt: addDays(today, -60) },
      actualStage: { value: 'Заселён, благоустройство двора не завершено', source: 'agent_note', updatedAt: addDays(today, -6) },
      declaredCompletion: { value: 'III кв. 2025', source: 'developer', updatedAt: addDays(today, -200) },
      documents: [{ title: 'Акт ввода в эксплуатацию (копия у агента)', source: 'verified', updatedAt: addDays(today, -60) }],
      isDemo: true,
    },
    {
      id: 'cx-toolor', developerId: 'dev-toolor', name: 'Пример-Джал', cityId: 'bishkek', districtId: 'dzhal', address: 'мкр Джал',
      declaredStage: { value: 'Монолитные работы, 12 из 12 этажей', source: 'developer', sourceTitle: 'менеджер отдела продаж', updatedAt: addDays(today, -15) },
      actualStage: { value: 'Монолит 9 из 12 этажей (видно с дороги)', source: 'agent_note', updatedAt: addDays(today, -3) },
      declaredCompletion: { value: 'IV кв. 2027', source: 'developer', updatedAt: addDays(today, -15) },
      documents: [{ title: 'Разрешение на строительство (запросить копию)', source: 'developer', updatedAt: addDays(today, -15) }],
      isDemo: true,
    },
  ];

  // сделка — на этой неделе (не позже воскресенья), чтобы был виден контроль справок к дате сделки
  const daysToSunday = (7 - toLocal(now).dow) % 7;
  const deals: Deal[] = [
    { id: 'd-golden', propertyId: 'p-golden', buyerClientId: 'c-bakyt', sellerClientId: 'c-gulnara', stage: 'задаток', dealDate: addDays(today, Math.min(3, daysToSunday)), amount: 162000, currency: 'USD', isDemo: true },
  ];
  const documents: DealDocument[] = [
    {
      id: 'doc-encumbrance', dealId: 'd-golden', title: 'Справка об отсутствии обременений («Кадастр»)', status: 'needs_check',
      issuedAt: addDays(today, -10), receivedAt: addDays(today, -8),
      extracted: [
        { name: 'address', label: 'Адрес', value: 'г. Бишкек, ул. Токтогула, 89, кв. 14', confidence: 0.86, doubtful: [33, 34], snippet: '…ул. Токтогула, д. 89, кв. 14…' },
        { name: 'objectId', label: 'Идентификационный код', value: '1-04-03-0012-0045-01-014', confidence: 0.72, doubtful: [17, 18], snippet: 'Идент. код: 1-04-03-0012-0045-01-014' },
        { name: 'owner', label: 'Правообладатель', value: 'Бейшеналиева Гульнара', confidence: 0.93, snippet: 'Правообладатель: Бейшеналиева Г.' },
        { name: 'encumbrances', label: 'Ограничения (обременения)', value: 'не зарегистрированы', confidence: 0.9, snippet: 'Обременения: не зарегистрированы' },
      ],
      isDemo: true,
    },
    { id: 'doc-techpass', dealId: 'd-golden', title: 'Технический паспорт', status: 'received', receivedAt: addDays(today, -8), isDemo: true },
    { id: 'doc-prev', dealId: 'd-golden', title: 'Правоустанавливающий документ продавца', status: 'need_request', isDemo: true },
    { id: 'doc-spouse', dealId: 'd-golden', title: 'Согласие супруга на продажу', status: 'need_request', isDemo: true },
  ];

  return {
    clients,
    requests,
    properties,
    links,
    showings,
    tasks,
    interactions,
    voiceNotes: [],
    listings,
    snapshots,
    market,
    closedDeals,
    developers,
    complexes,
    deals,
    documents,
    drafts: [],
    fx: { date: today, usdKgs: SAMPLE_RATE, source: 'тестовый курс' },
    settings: { ...DEFAULT_SETTINGS, agentName: 'Агент' },
  };
}
