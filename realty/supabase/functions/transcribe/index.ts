// Расшифровка аудио: надиктовка, голосовое сообщение клиента или запись звонка.
// Распознавание речи — Deepgram (ключ DEEPGRAM_API_KEY в секретах функций).
// Голосовые и записи звонков обрабатываются только с подтверждённым правом на использование
// и сохраняются в закрытый бакет call-recordings/<user_id>/…; надиктовки агента не сохраняются.
import { bishkekDate, handler, HttpError, json, requireUser, secret } from '../_shared/http.ts';

const MAX_BYTES = 100 * 1024 * 1024;

Deno.serve(handler(async (req) => {
  const { user, db } = await requireUser(req);
  const form = await req.formData();
  const audio = form.get('audio');
  if (!(audio instanceof File)) throw new HttpError(400, 'Нет аудиофайла (поле audio)');
  if (audio.size > MAX_BYTES) throw new HttpError(413, 'Файл больше 100 МБ');
  const kind = String(form.get('kind') ?? 'dictation');
  const consent = String(form.get('consent') ?? '') === 'true';
  if (kind !== 'dictation' && !consent) {
    throw new HttpError(403, 'Голосовые сообщения и записи звонков обрабатываются только с подтверждённым правом на использование записи', 'consent_required');
  }
  const language = String(form.get('language') ?? 'ru');
  const keywords = String(form.get('keywords') ?? '')
    .split('|')
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 50);

  const bytes = new Uint8Array(await audio.arrayBuffer());
  const params = new URLSearchParams({
    model: Deno.env.get('DEEPGRAM_MODEL') ?? 'nova-2',
    language,
    smart_format: 'true',
    punctuate: 'true',
    diarize: kind === 'call_recording' ? 'true' : 'false',
  });
  // имена клиентов и названия районов — подсказки распознавателю (кыргызские имена в оригинале)
  for (const k of keywords) params.append('keywords', k);
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: 'POST',
    headers: { Authorization: `Token ${secret('DEEPGRAM_API_KEY', 'Расшифровка аудио')}`, 'Content-Type': audio.type || 'audio/mpeg' },
    body: bytes,
  });
  if (!res.ok) {
    console.error('Deepgram', res.status, await res.text());
    throw new HttpError(502, 'Сервис распознавания речи недоступен', 'upstream');
  }
  const data = await res.json();
  const alt = data?.results?.channels?.[0]?.alternatives?.[0];
  let text: string = alt?.transcript ?? '';
  // запись звонка: реплики по говорящим
  const paragraphs = alt?.paragraphs?.paragraphs as { speaker?: number; sentences: { text: string }[] }[] | undefined;
  if (kind === 'call_recording' && paragraphs?.length) {
    text = paragraphs.map((p) => `Собеседник ${(p.speaker ?? 0) + 1}: ${p.sentences.map((s) => s.text).join(' ')}`).join('\n');
  }

  let audioPath: string | undefined;
  if (kind !== 'dictation') {
    const ext = (audio.name.split('.').pop() || 'm4a').toLowerCase().replace(/[^a-z0-9]/g, '');
    audioPath = `${user.id}/${bishkekDate(new Date())}/${crypto.randomUUID()}.${ext}`;
    const up = await db.storage.from('call-recordings').upload(audioPath, bytes, { contentType: audio.type || 'audio/mpeg', upsert: false });
    if (up.error) {
      console.error('storage', up.error.message);
      audioPath = undefined;
    }
  }
  return json({ text, audioPath, confidence: alt?.confidence ?? null });
}));
