// Хранилище на устройстве: zustand + AsyncStorage (в браузере — localStorage).
// Все изменения проходят через чистые функции из src/domain, поэтому логика
// одинакова в приложении и в тестах. Демо-данные помечены isDemo.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { buildDemoData } from '@/domain/seed';
import { emptyState, withoutDemo, type DataState } from '@/domain/state';
import type { FxRate } from '@/domain/types';
import { localDate } from '@/domain/time';

export interface AppState extends DataState {
  hydrated: boolean;
  seededAt?: string;
  update: (fn: (s: DataState) => DataState) => void;
  resetDemo: () => void;
  clearDemo: () => void;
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
      ...emptyState({ date: localDate(), usdKgs: 87.5, source: 'демо-курс' }),
      hydrated: false,
      update: (fn) => set(fn(pickData(get()))),
      resetDemo: () => {
        const real = withoutDemo(pickData(get()));
        const demo = buildDemoData(new Date());
        const merge = <K extends keyof DataState>(k: K) => {
          const a = real[k];
          const b = demo[k];
          return (Array.isArray(a) && Array.isArray(b) ? [...b, ...a] : a) as DataState[K];
        };
        set({
          ...real,
          clients: merge('clients'),
          requests: merge('requests'),
          properties: merge('properties'),
          links: merge('links'),
          showings: merge('showings'),
          tasks: merge('tasks'),
          interactions: merge('interactions'),
          listings: merge('listings'),
          snapshots: merge('snapshots'),
          market: merge('market'),
          closedDeals: merge('closedDeals'),
          developers: merge('developers'),
          complexes: merge('complexes'),
          deals: merge('deals'),
          documents: merge('documents'),
          seededAt: new Date().toISOString(),
        });
      },
      clearDemo: () => set(withoutDemo(pickData(get()))),
      setFx: (fx) => set({ fx }),
    }),
    {
      name: 'realty-assistant-v1',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ ...pickData(s), seededAt: s.seededAt }),
      onRehydrateStorage: () => (state, error) => {
        if (error) console.warn('Не удалось прочитать данные', error);
        const s = useStore.getState();
        if (!state?.seededAt && !s.seededAt) {
          // первый запуск: загружаем демо-данные Бишкека
          useStore.setState({ ...buildDemoData(new Date()), seededAt: new Date().toISOString(), hydrated: true });
        } else {
          useStore.setState({ hydrated: true });
        }
      },
    },
  ),
);

export const now = () => new Date();
export const getData = (): DataState => pickData(useStore.getState());
