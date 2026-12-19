// Поиск по своей базе обычным языком с источниками.
// 1) Фрагменты ищутся от имени пользователя (RLS): полнотекстово всегда, по смыслу (pgvector) —
//    если задан ключ эмбеддингов VOYAGE_API_KEY. Чужие записи в выборку не попадают.
// 2) Claude отвечает только по найденным фрагментам и указывает, какие использовал.
//    Если подтверждения нет — так и говорит.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { claudeJson, S } from '../_shared/claude.ts';
import { handler, HttpError, json, requireUser } from '../_shared/http.ts';

interface Chunk {
  source_table: string;
  source_id: string;
  client_id: string | null;
  property_id: string | null;
  deal_id: string | null;
  title: string | null;
  content: string;
  at: string | null;
}

const VOYAGE_MODEL = 'voyage-3.5'; // 1024 измерения — как колонка search_chunks.embedding

async function embed(texts: string[], inputType: 'query' | 'document'): Promise<number[][] | null> {
  const key = Deno.env.get('VOYAGE_API_KEY');
  if (!key || !texts.length) return null;
  const res = await fetch('https://api.voyageai.com/v1/embeddings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: texts, model: VOYAGE_MODEL, input_type: inputType }),
  });
  if (!res.ok) {
    console.error('Voyage', res.status, await res.text());
    return null;
  }
  const data = (await res.json()) as { data: { embedding: number[]; index: number }[] };
  return data.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

/** Догоняем векторы для новых фрагментов пользователя (небольшими порциями). */
async function backfill(db: SupabaseClient): Promise<void> {
  if (!Deno.env.get('VOYAGE_API_KEY')) return;
  const { data } = await db.from('search_chunks').select('source_table, source_id, content').is('embedding', null).limit(64);
  if (!data?.length) return;
  const vectors = await embed(data.map((c) => c.content.slice(0, 4000)), 'document');
  if (!vectors) return;
  await Promise.all(
    data.map((c, i) =>
      db.from('search_chunks').update({ embedding: vectors[i], embedded_at: new Date().toISOString() }).eq('source_table', c.source_table).eq('source_id', c.source_id),
    ),
  );
}

function sourceOf(c: Chunk) {
  switch (c.source_table) {
    case 'interactions':
      return { type: 'interaction', id: c.source_id, clientId: c.client_id ?? undefined, propertyId: c.property_id ?? undefined };
    case 'voice_notes':
      return { type: 'voice', id: c.source_id };
    case 'properties':
      return { type: 'property', id: c.source_id };
    case 'clients':
      return { type: 'client', id: c.source_id };
    case 'deal_documents':
      return { type: 'document', id: c.source_id, dealId: c.deal_id ?? '' };
    default:
      return { type: 'interaction', id: c.source_id };
  }
}

const TITLE: Record<string, string> = {
  interactions: 'История общения',
  voice_notes: 'Расшифровка',
  properties: 'Объект',
  clients: 'Клиент',
  deal_documents: 'Документ сделки',
};

Deno.serve(handler(async (req) => {
  const { db } = await requireUser(req);
  const { query } = (await req.json()) as { query?: string };
  const q = (query ?? '').trim();
  if (!q) throw new HttpError(400, 'Пустой вопрос');

  await backfill(db);
  const found = new Map<string, Chunk>();
  const fts = await db.rpc('search_chunks_text', { query_text: q, match_count: 12 });
  if (fts.error) throw new HttpError(500, 'Ошибка поиска');
  for (const c of fts.data as Chunk[]) found.set(`${c.source_table}:${c.source_id}`, c);
  const qv = await embed([q], 'query');
  if (qv) {
    const vec = await db.rpc('match_search_chunks', { query_embedding: qv[0], match_count: 12 });
    for (const c of (vec.data ?? []) as Chunk[]) found.set(`${c.source_table}:${c.source_id}`, c);
  }
  const chunks = Array.from(found.values()).slice(0, 20);
  if (!chunks.length) {
    return json({ summary: 'Подтверждения в базе нет: в ваших заметках, расшифровках и документах такого не нашлось.', hits: [], engine: 'server' });
  }

  const listing = chunks
    .map((c, i) => `[${i}] ${TITLE[c.source_table] ?? c.source_table}${c.title ? ` · ${c.title}` : ''}${c.at ? ` · ${c.at.slice(0, 10)}` : ''}\n${c.content.slice(0, 1500)}`)
    .join('\n\n');
  const r = await claudeJson<{ answer: string; confirmed: boolean; used: number[] }>({
    system:
      'Ты помощник агента по недвижимости. Отвечай на вопрос агента по-русски, кратко, ТОЛЬКО по приведённым фрагментам из его базы. Не добавляй фактов, которых нет во фрагментах. Если фрагменты не подтверждают ответ, confirmed=false и ответ начинается словами «Подтверждения в базе нет». В used перечисли номера фрагментов, на которых основан ответ.',
    content: `Вопрос: ${q}\n\nФрагменты:\n${listing}`,
    schema: S.obj({ answer: S.str(), confirmed: S.bool(), used: S.arr(S.int()) }),
    effort: 'low',
    maxTokens: 3000,
  });
  const used = r.used.filter((i) => Number.isInteger(i) && i >= 0 && i < chunks.length);
  return json({
    summary: r.answer,
    confirmed: r.confirmed && used.length > 0,
    hits: used.map((i) => ({
      title: TITLE[chunks[i].source_table] ?? chunks[i].source_table,
      detail: [chunks[i].title, chunks[i].at?.slice(0, 10)].filter(Boolean).join(' · '),
      quote: chunks[i].content.slice(0, 400),
      source: sourceOf(chunks[i]),
      score: 1,
    })),
    engine: 'server',
  });
}));
