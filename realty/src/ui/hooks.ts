import { useEffect, useState } from 'react';
import { useStore } from '@/store/store';
import type { Client, Property } from '@/domain/types';

/** Текущее время, обновляется раз в минуту — для «просрочено», «через 20 минут» и т.п. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function useClient(id?: string): Client | undefined {
  return useStore((s) => (id ? s.clients.find((c) => c.id === id) : undefined));
}

export function useProperty(id?: string): Property | undefined {
  return useStore((s) => (id ? s.properties.find((p) => p.id === id) : undefined));
}

export function useHasDemo(): boolean {
  return useStore((s) => s.clients.some((c) => c.isDemo) || s.properties.some((p) => p.isDemo));
}
