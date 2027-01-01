// Хранилище на устройстве: zustand + AsyncStorage (в браузере — localStorage).
// Все изменения проходят через чистые функции из src/domain, поэтому логика
// одинакова в приложении и в тестах. Первый запуск — пустая база: агент вносит свои данные.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { removeLegacyDemo } from '@/domain/cleanup';
import { DEFAULT_SETTINGS, emptyState, NO_RATE, type DataState } from '@/domain/state';
import type { FxRate } from '@/domain/types';

export interface AppState extends DataState {
  hydrated: boolean;
  update: (fn: (s: DataState) => DataState) => void;
  setFx: (fx: FxRate) => void;
}

const pickData = (s: AppState): DataState => ({
  clients: s.clients,
  requests: s.requests,
  properties: s.properties,
  links: s.links,
  showings: s.showings,
  tasks: s.tasks,
  interactions: s.interactions,
  voiceNotes: s.voiceNotes,
  listings: s.listings,
  snapshots: s.snapshots,
  market: s.market,
  closedDeals: s.closedDeals,
  developers: s.developers,
  complexes: s.complexes,
  deals: s.deals,
  documents: s.documents,
  drafts: s.drafts,
  fx: s.fx,
  settings: s.settings,
});

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      ...emptyState(NO_RATE),
      hydrated: false,
      update: (fn) => set(fn(pickData(get()))),
      setFx: (fx) => set({ fx }),
    }),
    {
      name: 'realty-assistant-v1',
      // v2: демо-данных больше нет — при обновлении они удаляются, реальные записи остаются
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => pickData(s),
      migrate: (persisted, version) => {
        const p = persisted as DataState & { seededAt?: string };
        if (version < 2 && p?.clients) {
          const { seededAt: _seeded, ...data } = p;
          const base = { ...emptyState(NO_RATE), ...data, settings: { ...DEFAULT_SETTINGS, ...data.settings } };
          return removeLegacyDemo(base).state;
        }
        return p;
      },
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.warn('Не удалось прочитать данные', error);
        useStore.setState({ hydrated: true });
      },
    },
  ),
);

export const now = () => new Date();
export const getData = (): DataState => pickData(useStore.getState());
