// Подключение к серверу (Supabase). Ключи интеграций (распознавание речи, Claude, OCR)
// хранятся только на сервере в секретах Edge Functions; приложение знает лишь адрес
// проекта и публичный anon-ключ, доступ к данным ограничен политиками RLS.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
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
    client = createClient(url, anonKey, {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: Platform.OS === 'web' },
    });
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

// ── Вход по одноразовому коду из письма (без пароля) ──

export async function sendLoginCode(email: string): Promise<void> {
  const sb = supabase();
  if (!sb) throw new NotConfiguredError();
  const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyLoginCode(email: string, code: string): Promise<void> {
  const sb = supabase();
  if (!sb) throw new NotConfiguredError();
  const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  await supabase()?.auth.signOut();
}

/** Текущая сессия пользователя (null — не вошёл или сервер не подключён). */
export function useServerSession(): Session | null {
  const [session, setSession] = useState<Session | null>(null);
  const url = useStore((s) => s.settings.serverUrl);
  const key = useStore((s) => s.settings.serverAnonKey);
  useEffect(() => {
    const sb = supabase();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [url, key]);
  // без адреса и ключа сессии нет, даже если в состоянии осталась прежняя
  return (url || process.env.EXPO_PUBLIC_SUPABASE_URL) && (key || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) ? session : null;
}

export async function currentUserId(): Promise<string | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.user.id ?? null;
}

function base64ToBytes(b64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = b64.replace(/^data:[^,]*,/, '').replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (chars.indexOf(clean[i]) << 18) | (chars.indexOf(clean[i + 1]) << 12) | ((chars.indexOf(clean[i + 2]) & 63) << 6) | (chars.indexOf(clean[i + 3]) & 63);
    out[o++] = (n >> 16) & 255;
    if (clean[i + 2] !== undefined) out[o++] = (n >> 8) & 255;
    if (clean[i + 3] !== undefined) out[o++] = n & 255;
  }
  return out.slice(0, o);
}

/**
 * Загрузка файла в закрытый бакет (documents, call-recordings, photos).
 * Путь всегда начинается с id пользователя — так требуют политики хранилища.
 */
export async function uploadPrivate(bucket: 'documents' | 'call-recordings' | 'photos', relPath: string, data: { base64?: string | null; uri?: string }, contentType: string): Promise<string> {
  const sb = supabase();
  const uid = await currentUserId();
  if (!sb || !uid) throw new Error('Войдите в аккаунт в настройках');
  let body: Uint8Array | Blob;
  if (data.base64) body = base64ToBytes(data.base64);
  else if (data.uri) body = await (await fetch(data.uri)).blob();
  else throw new Error('Нет данных файла');
  const path = `${uid}/${relPath}`;
  const { error } = await sb.storage.from(bucket).upload(path, body, { contentType, upsert: true });
  if (error) throw error;
  return path;
}

/** Временная ссылка на файл из закрытого бакета (по умолчанию на 10 минут). */
export async function signedUrl(bucket: 'documents' | 'call-recordings' | 'photos', path: string, seconds = 600): Promise<string | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.storage.from(bucket).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}
