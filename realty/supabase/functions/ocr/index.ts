// Распознавание изображений через Claude (зрение):
//  • listing_stats — скриншот статистики объявления House.kg / Lalafo → цифры просмотров,
//    избранного, обращений, сообщений; агент подтверждает их перед сохранением;
//  • deal_document — фото/скан документа сделки → поля (адрес, собственник, код объекта,
//    обременения, дата выдачи) с уверенностью и индексами сомнительных символов.
// Модель переписывает только то, что видно; неразборчивое помечается, а не угадывается.
import { claudeJson, S } from '../_shared/claude.ts';
import { handler, HttpError, json, requireUser } from '../_shared/http.ts';

const MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BASE64 = 7_000_000; // ≈ 5 МБ изображения

const STATS_SCHEMA = S.obj({
  platform: S.enum(['house_kg', 'lalafo', 'other', 'unknown']),
  date: S.nullable(S.str('Дата статистики YYYY-MM-DD, если видна на скриншоте')),
  views: S.nullable(S.int('Просмотры, если видны')),
  favorites: S.nullable(S.int('Добавления в избранное, если видны')),
  contacts: S.nullable(S.int('Обращения: звонки, показы телефона, заявки — если видны')),
  messages: S.nullable(S.int('Сообщения/чаты, если видны')),
  counters_are_daily: S.nullable(S.bool('true — цифры за день, false — всего за всё время, null — неясно')),
  visible_text: S.str('Весь текст статистики с экрана, построчно, как есть'),
  doubts: S.arr(S.str(), 'Что прочитано неуверенно'),
});

const DOC_SCHEMA = S.obj({
  document_type: S.str('Что это за документ, как написано в заголовке'),
  fields: S.arr(
    S.obj({
      name: S.enum(['address', 'owner', 'objectId', 'encumbrances', 'issuedAt', 'other']),
      label: S.str('Название поля по-русски'),
      value: S.str('Значение символ в символ, как в документе; неразборчивый символ замени на наиболее вероятный и укажи его индекс в doubtful'),
      confidence: S.num('Уверенность 0..1'),
      doubtful: S.arr(S.int(), 'Индексы (с нуля) сомнительных символов в value'),
      snippet: S.str('Строка документа, откуда взято значение'),
    }),
  ),
});

Deno.serve(handler(async (req) => {
  await requireUser(req);
  const body = (await req.json()) as { mode?: string; imageBase64?: string; mimeType?: string; title?: string };
  const data = body.imageBase64 ?? '';
  const mime = body.mimeType ?? 'image/jpeg';
  if (!data) throw new HttpError(400, 'Нет изображения');
  if (data.length > MAX_BASE64) throw new HttpError(413, 'Изображение слишком большое — уменьшите до 5 МБ');
  if (!MIME.has(mime)) throw new HttpError(415, 'Поддерживаются JPEG, PNG, WebP');
  const image = { type: 'image' as const, source: { type: 'base64' as const, media_type: mime as 'image/jpeg', data } };

  if (body.mode === 'listing_stats') {
    const r = await claudeJson<{
      platform: string; date: string | null; views: number | null; favorites: number | null; contacts: number | null;
      messages: number | null; counters_are_daily: boolean | null; visible_text: string; doubts: string[];
    }>({
      system:
        'Ты переписываешь цифры статистики объявления о недвижимости со скриншота (House.kg, Lalafo). Записывай только то, что видно. Не вычисляй и не угадывай: если показателя нет на экране — null. Обращения — это звонки, показы телефона, заявки. Если цифра читается неуверенно, укажи это в doubts.',
      content: [image, { type: 'text', text: 'Перепиши статистику с этого скриншота.' }],
      schema: STATS_SCHEMA,
      effort: 'low',
      maxTokens: 4000,
    });
    // текст в формате, который понимает разбор в приложении (parseStatsText), + исходный текст
    const lines = [
      r.views != null ? `Просмотры: ${r.views}` : '',
      r.favorites != null ? `Избранное: ${r.favorites}` : '',
      r.contacts != null ? `Обращения: ${r.contacts}` : '',
      r.messages != null ? `Сообщения: ${r.messages}` : '',
    ].filter(Boolean);
    return json({ text: [...lines, '', r.visible_text].join('\n').trim(), metrics: r });
  }

  if (body.mode === 'deal_document') {
    const r = await claudeJson<{ document_type: string; fields: { name: string; label: string; value: string; confidence: number; doubtful: number[]; snippet: string }[] }>({
      system:
        'Ты извлекаешь поля из фото документа для сделки с недвижимостью в Кыргызстане (технический паспорт, справка об обременениях, правоустанавливающий документ). Переписывай значения символ в символ, сохраняя написание кыргызских имён и адресов. Ничего не дополняй и не исправляй: если часть текста не видна, не достраивай её. Сомнительные символы (например, 1/7, 3/8, 0/О, номера квартир и дат) отмечай индексами в doubtful и снижай confidence. Если поле в документе отсутствует — не включай его. Ты не делаешь выводов о юридической чистоте — только переписываешь.',
      content: [image, { type: 'text', text: `Документ: «${(body.title ?? 'документ').slice(0, 200)}». Извлеки поля: адрес объекта, собственник (ФИО), код/идентификационный номер объекта, обременения/ограничения, дата выдачи.` }],
      schema: DOC_SCHEMA,
      effort: 'medium',
      maxTokens: 6000,
    });
    const fields = r.fields.map((f) => ({
      name: f.name === 'other' ? `other_${f.label}` : f.name,
      label: f.label,
      value: f.value,
      confidence: Math.max(0, Math.min(1, f.confidence)),
      doubtful: f.doubtful.filter((i) => Number.isInteger(i) && i >= 0 && i < f.value.length),
      snippet: f.snippet,
      confirmed: false, // сверку с оригиналом отмечает агент
    }));
    return json({ documentType: r.document_type, fields });
  }

  throw new HttpError(400, 'mode: listing_stats или deal_document');
}));
