// Общие помощники Edge Functions: CORS, ответы JSON, проверка пользователя.
// Ключи интеграций читаются только здесь, из секретов функций (Deno.env), в приложение не попадают.
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' } });
}

export function fail(status: number, message: string, code = 'error'): Response {
  return json({ error: code, message }, status);
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') {
    super(message);
  }
}

/** Клиент Supabase от имени пользователя: все запросы проходят через RLS. */
export async function requireUser(req: Request): Promise<{ user: User; db: SupabaseClient }> {
  const auth = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anon) throw new HttpError(500, 'Сервер не настроен: нет SUPABASE_URL / SUPABASE_ANON_KEY');
  const db = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (error || !data.user) throw new HttpError(401, 'Войдите в аккаунт в настройках приложения', 'unauthorized');
  return { user: data.user, db };
}

/** Клиент с правами service role — только для общих таблиц (курс валют). */
export function serviceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new HttpError(500, 'Сервер не настроен: нет SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, { auth: { persistSession: false } });
}

export function secret(name: string, purpose: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new HttpError(503, `${purpose}: на сервере не задан секрет ${name}`, 'not_configured');
  return v;
}

export function handler(fn: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return fail(405, 'Только POST');
    try {
      return await fn(req);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.message, e.code);
      console.error(e);
      return fail(500, 'Внутренняя ошибка сервера');
    }
  };
}

// ── Время Бишкека (UTC+6, без летнего времени) ──
export const BISHKEK_OFFSET_MIN = 360;

export function bishkekDate(d: Date): string {
  return new Date(d.getTime() + BISHKEK_OFFSET_MIN * 60000).toISOString().slice(0, 10);
}

export function bishkekWeekday(d: Date): string {
  const days = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  return days[new Date(d.getTime() + BISHKEK_OFFSET_MIN * 60000).getUTCDay()];
}

export function bishkekTime(d: Date): string {
  return new Date(d.getTime() + BISHKEK_OFFSET_MIN * 60000).toISOString().slice(11, 16);
}

/** Локальные дата и время Бишкека → ISO в UTC. */
export function atBishkek(date: string, hhmm: string): string {
  return new Date(`${date}T${hhmm.length === 5 ? hhmm : '11:00'}:00+06:00`).toISOString();
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
