// Доменные типы ассистента агента. Модуль не зависит от React Native,
// поэтому его используют и приложение, и тесты, и (по смыслу) серверная схема.

export type ID = string;
export type Currency = 'USD' | 'KGS';
export type ISODate = string; // 'YYYY-MM-DD' (дата по Бишкеку)
export type ISOTime = string; // ISO 8601 в UTC

export interface City {
  id: ID;
  name: string;
  tz: string;
  utcOffsetMinutes: number; // Бишкек: +360, без летнего времени
  center: LatLng;
  enabled: boolean;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface District {
  id: ID;
  cityId: ID;
  name: string;
  kind: 'район' | 'мкр' | 'жилмассив' | 'часть города';
  aliases: string[];
  center: LatLng;
}

export interface Landmark {
  id: ID;
  cityId: ID;
  name: string;
  aliases: string[];
  center: LatLng;
  districtId?: ID;
}

export type ClientRole =
  | 'покупатель'
  | 'продавец'
  | 'арендатор'
  | 'арендодатель'
  | 'собственник'
  | 'инвестор';

export interface Client {
  id: ID;
  name: string;
  phones: string[];
  whatsapp?: string;
  telegram?: string;
  roles: ClientRole[];
  gender?: 'f' | 'm';
  language?: 'ru' | 'ky';
  source?: string;
  notes?: string;
  nextStep?: { text: string; taskId?: ID };
  createdAt: ISOTime;
  updatedAt: ISOTime;
  isDemo?: boolean;
}

export type RequestKind = 'buy' | 'sell' | 'rent' | 'rent_out';

export interface ClientRequest {
  id: ID;
  clientId: ID;
  kind: RequestKind;
  propertyTypes: PropertyType[];
  rooms: number[]; // допустимое число комнат, пусто — неважно
  budgetMin?: number;
  budgetMax?: number;
  currency: Currency;
  districtIds: ID[];
  propertyId?: ID; // для «продать»: собственный объект клиента
  notes?: string;
  status: 'active' | 'paused' | 'closed';
  updatedAt: ISOTime;
  isDemo?: boolean;
}

export type DealType = 'sale' | 'rent';
export type PropertyType = 'квартира' | 'дом' | 'участок' | 'коммерция' | 'комната';
export type PropertyStatus = 'черновик' | 'в работе' | 'задаток' | 'продан' | 'сдан' | 'снят';

export interface Property {
  id: ID;
  dealType: DealType;
  propertyType: PropertyType;
  cityId: ID;
  districtId?: ID;
  microdistrict?: string;
  address?: string;
  landmark?: string;
  location?: LatLng;
  locationPrecision?: 'exact' | 'approximate';
  rooms?: number;
  areaTotal?: number;
  areaKitchen?: number;
  floor?: number;
  floorsTotal?: number;
  series?: string;
  complexId?: ID;
  condition?: string;
  price?: number;
  currency?: Currency;
  ownerClientId?: ID;
  accessContact?: string;
  status: PropertyStatus;
  agentComment?: string; // личное, клиенту не показывается
  clientText?: string; // текст для клиента
  photos: Photo[];
  documents: Attachment[];
  createdAt: ISOTime;
  updatedAt: ISOTime;
  isDemo?: boolean;
}

export interface Photo {
  id: ID;
  originalUri: string; // оригинал не меняется
  editedUri?: string;
  edits?: PhotoEdits;
  isCover?: boolean;
}

export interface PhotoEdits {
  rotate: number; // градусы, в т.ч. выравнивание горизонта
  crop?: { x: number; y: number; w: number; h: number }; // доли 0..1
  brightness: number; // 1 = без изменений
  contrast: number;
  sharpen: number; // 0..1
}

export interface Attachment {
  id: ID;
  title: string;
  uri?: string;
  kind: 'document' | 'link';
  addedAt: ISOTime;
}

export type PropertyRelation = 'owner' | 'interested' | 'shown' | 'offered' | 'rejected';

export interface PropertyLink {
  id: ID;
  clientId: ID;
  propertyId: ID;
  relation: PropertyRelation;
  createdAt: ISOTime;
  isDemo?: boolean;
}

export type ShowingOutcome = 'liked' | 'rejected' | 'thinking';

export interface Showing {
  id: ID;
  clientId: ID;
  propertyId: ID;
  startsAt: ISOTime;
  endsAt: ISOTime;
  meetingPoint?: string;
  accessContact?: string;
  status: 'planned' | 'done' | 'canceled';
  outcome?: ShowingOutcome;
  outcomeReason?: string;
  confirmationSentAt?: ISOTime;
  createdAt: ISOTime;
  isDemo?: boolean;
}

export type Due =
  | { kind: 'exact'; at: ISOTime }
  | { kind: 'window'; start: ISOTime; end: ISOTime }
  | { kind: 'date'; date: ISODate }
  | { kind: 'none' };

export type TaskOrigin = 'agent_promise' | 'assistant_suggestion' | 'manual' | 'system';
export type TaskKind = 'call' | 'send' | 'meet' | 'document' | 'followup' | 'other';

export interface Task {
  id: ID;
  title: string;
  kind: TaskKind;
  due: Due;
  status: 'open' | 'done' | 'canceled' | 'suggested' | 'dismissed';
  origin: TaskOrigin;
  clientId?: ID;
  propertyId?: ID;
  showingId?: ID;
  dealId?: ID;
  sourceNoteId?: ID;
  reason?: string; // почему ассистент предлагает
  createdAt: ISOTime;
  completedAt?: ISOTime;
  isDemo?: boolean;
}

export type InteractionKind = 'note' | 'call' | 'message' | 'showing' | 'feedback' | 'voice' | 'system';

export interface Interaction {
  id: ID;
  kind: InteractionKind;
  text: string;
  clientId?: ID;
  propertyId?: ID;
  showingId?: ID;
  sentiment?: 'liked' | 'disliked' | 'mixed';
  sourceNoteId?: ID;
  at: ISOTime;
  isDemo?: boolean;
}

export interface VoiceNote {
  id: ID;
  kind: 'dictation' | 'voice_message' | 'call_recording';
  transcript: string; // исходная расшифровка сохраняется без изменений
  summary?: string;
  audioUri?: string;
  audioPath?: string; // путь в закрытом бакете call-recordings на сервере
  consentConfirmed?: boolean;
  parsed?: unknown;
  createdAt: ISOTime;
  isDemo?: boolean;
}

// ── Публикации и мониторинг ──────────────────────────────────────────

export type Platform = 'house_kg' | 'lalafo' | 'instagram' | 'other';

export interface Listing {
  id: ID;
  propertyId: ID;
  platform: Platform;
  url?: string;
  externalId?: string;
  title?: string;
  price?: number;
  currency?: Currency;
  status: 'active' | 'removed' | 'paused';
  publishedAt?: ISODate;
  counterMode: 'cumulative' | 'daily';
  createdAt: ISOTime;
  isDemo?: boolean;
}

export type SnapshotSource = 'import_csv' | 'screenshot' | 'manual' | 'connector';

export interface ListingSnapshot {
  id: ID;
  listingId: ID;
  date: ISODate; // дата по Бишкеку
  takenAt: ISOTime;
  source: SnapshotSource;
  status: 'ok' | 'removed';
  views?: number;
  favorites?: number;
  contacts?: number; // обращения: звонки, показ телефона, заявки
  messages?: number;
  confirmedAt?: ISOTime;
  raw?: string;
  isDemo?: boolean;
}

export interface MarketListing {
  id: ID;
  platform: Platform;
  url?: string;
  cityId: ID;
  districtId?: ID;
  complexName?: string;
  series?: string;
  dealType: DealType;
  propertyType: PropertyType;
  rooms?: number;
  areaTotal?: number;
  floor?: number;
  floorsTotal?: number;
  condition?: string;
  price: number;
  currency: Currency;
  publishedAt?: ISODate;
  seenAt: ISODate;
  location?: LatLng;
  isDemo?: boolean;
}

export interface ClosedDeal {
  id: ID;
  propertyId?: ID;
  districtId?: ID;
  complexName?: string;
  series?: string;
  rooms?: number;
  areaTotal?: number;
  condition?: string;
  price: number;
  currency: Currency;
  closedAt: ISODate;
  verified: boolean;
  isDemo?: boolean;
}

// ── Застройщики ──────────────────────────────────────────────────────

export type Provenance = 'developer' | 'verified' | 'agent_note';

export interface Fact<T = string> {
  value: T;
  source: Provenance;
  sourceTitle?: string;
  updatedAt: ISODate;
}

export interface Developer {
  id: ID;
  name: string;
  phones: string[];
  website?: string;
  address?: string;
  notes: Fact[];
  isDemo?: boolean;
}

export interface Complex {
  id: ID;
  developerId: ID;
  name: string;
  cityId: ID;
  districtId?: ID;
  address?: string;
  location?: LatLng;
  declaredStage?: Fact;
  actualStage?: Fact;
  declaredCompletion?: Fact;
  documents: { title: string; url?: string; source: Provenance; updatedAt: ISODate }[];
  isDemo?: boolean;
}

// ── Сделки и документы ───────────────────────────────────────────────

export type DocStatus = 'need_request' | 'received' | 'needs_check' | 'verified';

export interface ExtractedField {
  name: 'address' | 'objectId' | 'owner' | 'encumbrances' | 'issuedAt' | string;
  label: string;
  value: string;
  confidence: number; // 0..1
  doubtful?: number[]; // индексы сомнительных символов
  snippet?: string; // фрагмент оригинала
  confirmed?: boolean; // агент сверил значение с оригиналом
}

export interface DealDocument {
  id: ID;
  dealId: ID;
  title: string;
  status: DocStatus;
  issuedAt?: ISODate;
  receivedAt?: ISODate;
  fileUri?: string;
  remotePath?: string; // путь в закрытом бакете documents на сервере
  verifiedBy?: string;
  verifiedAt?: ISOTime;
  extracted?: ExtractedField[];
  legalBasis?: { title: string; url?: string }; // официальное основание обязательности/срока
  validDays?: number; // только при наличии legalBasis
  recheckBy?: ISODate;
  isDemo?: boolean;
}

export interface Deal {
  id: ID;
  propertyId: ID;
  buyerClientId?: ID;
  sellerClientId?: ID;
  stage: 'подготовка' | 'задаток' | 'сделка назначена' | 'закрыта' | 'сорвалась';
  dealDate?: ISODate;
  amount?: number;
  currency?: Currency;
  isDemo?: boolean;
}

export interface FxRate {
  date: ISODate;
  usdKgs: number;
  source: string; // 'НБКР', 'введён вручную' или 'не задан' (usdKgs = 0)
}

export interface Settings {
  cityId: ID;
  agentName: string;
  agentGender: 'f' | 'm';
  agentPhone?: string;
  watermark: string;
  reportTime: string; // 'HH:MM' по Бишкеку
  defaultCurrency: Currency;
  serverUrl?: string;
  serverAnonKey?: string;
  reminders?: ReminderSettings;
  onboarded?: boolean; // агент прошёл знакомство при первом запуске
}

/** Локальные напоминания на телефоне (без сервера и без сети). */
export interface ReminderSettings {
  enabled: boolean;
  tasks: boolean; // задачи: точное время, начало окна, утро дня
  showings: boolean; // показы — заранее, за showingLeadMin минут
  report: boolean; // ежедневный отчёт по публикациям — в reportTime
  showingLeadMin: number;
}
