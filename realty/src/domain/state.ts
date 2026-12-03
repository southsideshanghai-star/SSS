import type {
  Client,
  ClientRequest,
  ClosedDeal,
  Complex,
  Deal,
  DealDocument,
  Developer,
  FxRate,
  Interaction,
  Listing,
  ListingSnapshot,
  MarketListing,
  Property,
  PropertyLink,
  Settings,
  Showing,
  Task,
  VoiceNote,
} from './types';

export interface MessageDraft {
  id: string;
  channel: 'whatsapp' | 'telegram' | 'house_kg' | 'lalafo' | 'instagram';
  text: string;
  clientId?: string;
  propertyId?: string;
  createdAt: string;
  sentAt?: string; // отметка ставится только после подтверждения агентом
}

export interface DataState {
  clients: Client[];
  requests: ClientRequest[];
  properties: Property[];
  links: PropertyLink[];
  showings: Showing[];
  tasks: Task[];
  interactions: Interaction[];
  voiceNotes: VoiceNote[];
  listings: Listing[];
  snapshots: ListingSnapshot[];
  market: MarketListing[];
  closedDeals: ClosedDeal[];
  developers: Developer[];
  complexes: Complex[];
  deals: Deal[];
  documents: DealDocument[];
  drafts: MessageDraft[];
  fx: FxRate;
  settings: Settings;
}

export const DEFAULT_SETTINGS: Settings = {
  cityId: 'bishkek',
  agentName: 'Агент',
  agentGender: 'm',
  watermark: 'Агент · +996 555 00 00 00',
  reportTime: '09:00',
  defaultCurrency: 'USD',
};

export function emptyState(fx: FxRate): DataState {
  return {
    clients: [],
    requests: [],
    properties: [],
    links: [],
    showings: [],
    tasks: [],
    interactions: [],
    voiceNotes: [],
    listings: [],
    snapshots: [],
    market: [],
    closedDeals: [],
    developers: [],
    complexes: [],
    deals: [],
    documents: [],
    drafts: [],
    fx,
    settings: DEFAULT_SETTINGS,
  };
}

/** Удаляет демонстрационные записи, оставляя реальные. */
export function withoutDemo(s: DataState): DataState {
  const keep = <T extends { isDemo?: boolean }>(a: T[]) => a.filter((x) => !x.isDemo);
  return {
    ...s,
    clients: keep(s.clients),
    requests: keep(s.requests),
    properties: keep(s.properties),
    links: keep(s.links),
    showings: keep(s.showings),
    tasks: keep(s.tasks),
    interactions: keep(s.interactions),
    voiceNotes: keep(s.voiceNotes),
    listings: keep(s.listings),
    snapshots: keep(s.snapshots),
    market: keep(s.market),
    closedDeals: keep(s.closedDeals),
    developers: keep(s.developers),
    complexes: keep(s.complexes),
    deals: keep(s.deals),
    documents: keep(s.documents),
  };
}
