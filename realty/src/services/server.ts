// Подключение к серверу (Supabase). Ключи интеграций (распознавание речи, Claude, OCR)
// хранятся только на сервере в секретах Edge Functions; приложение знает лишь адрес
// проекта и публичный anon-ключ, доступ к данным ограничен политиками RLS.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useStore } from '@/store/store';

let client: SupabaseClient | null = null;
let clientKey = '';

export function serverConfig(): { url?: string; anonKey?: string } {
  const s = useStore.getState().settings;
  return {
    url: s.serverUrl || process.env.EXPO_PUBLIC_SUPABASE_URL || undefined,
    anonKey: s.serverAnonKey || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || undefined,
  };
}

export function isServerConfigured(): boolean {
  const c = serverConfig();
  return !!(c.url && c.anonKey);
}

export function supabase(): SupabaseClient | null {
  const { url, anonKey } = serverConfig();
  if (!url || !anonKey) return null;
  const key = `${url}|${anonKey}`;
  if (!client || clientKey !== key) {
    client = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    clientKey = key;
  }
  return client;
}

export class NotConfiguredError extends Error {
  constructor() {
    super('Сервер не подключён');
  }
}

/** Вызов Edge Function. Бросает NotConfiguredError, если сервер не настроен. */
export async function callFunction<T>(name: string, body: unknown): Promise<T> {
  const sb = supabase();
  if (!sb) throw new NotConfiguredError();
  const { data, error } = await sb.functions.invoke(name, { body: body as Record<string, unknown> });
  if (error) throw error;
  return data as T;
}

export async function callFunctionForm<T>(name: string, form: FormData): Promise<T> {
  const sb = supabase();
  if (!sb) throw new NotConfiguredError();
  const { data, error } = await sb.functions.invoke(name, { body: form });
  if (error) throw error;
  return data as T;
}
