// Вызов Claude со строго заданной JSON-схемой ответа.
// • модель claude-opus-5-5, адаптивное размышление, явный уровень effort;
// • серверный запасной вариант (fallbacks: "default"): если модель отклонит запрос
//   по правилам безопасности, Anthropic сам повторит его на рекомендованной модели;
// • если отказала вся цепочка (stop_reason = "refusal"), функция возвращает 422 —
//   приложение тогда разбирает заметку локально.
import Anthropic from 'npm:@anthropic-ai/sdk';
import { HttpError, secret } from './http.ts';

export const MODEL = 'claude-opus-5-5';

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: secret('ANTHROPIC_API_KEY', 'Разбор через Claude') });
  return client;
}

export type Effort = 'low' | 'medium' | 'high';
type UserContent = Anthropic.Beta.Messages.BetaContentBlockParam[];

export async function claudeJson<T>(opts: {
  system: string;
  content: string | UserContent;
  schema: Record<string, unknown>;
  effort: Effort;
  maxTokens?: number;
}): Promise<T> {
  let res: Anthropic.Beta.Messages.BetaMessage;
  try {
    res = await anthropic().beta.messages.create({
      model: MODEL,
      max_tokens: opts.maxTokens ?? 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: opts.effort, format: { type: 'json_schema', schema: opts.schema } },
      system: opts.system,
      messages: [{ role: 'user', content: opts.content }],
    });
  } catch (e) {
    if (e instanceof Anthropic.APIError) {
      console.error('Claude API', e.status, e.message);
      throw new HttpError(502, 'Сервис разбора временно недоступен', 'upstream');
    }
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new HttpError(422, 'Запрос отклонён моделью — разберите заметку на телефоне', 'refusal');
  if (res.stop_reason === 'max_tokens') throw new HttpError(502, 'Ответ модели обрезан', 'truncated');
  const text = res.content.find((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text')?.text;
  if (!text) throw new HttpError(502, 'Пустой ответ модели', 'empty');
  return JSON.parse(text) as T;
}

/** Помощники для JSON-схем структурированного ответа (все объекты — additionalProperties: false). */
export const S = {
  str: (description?: string) => ({ type: 'string', ...(description ? { description } : {}) }),
  num: (description?: string) => ({ type: 'number', ...(description ? { description } : {}) }),
  int: (description?: string) => ({ type: 'integer', ...(description ? { description } : {}) }),
  bool: (description?: string) => ({ type: 'boolean', ...(description ? { description } : {}) }),
  enum: (values: string[], description?: string) => ({ type: 'string', enum: values, ...(description ? { description } : {}) }),
  arr: (items: unknown, description?: string) => ({ type: 'array', items, ...(description ? { description } : {}) }),
  nullable: (s: Record<string, unknown>) => ({ anyOf: [s, { type: 'null' }] }),
  obj: (properties: Record<string, unknown>, description?: string) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
    ...(description ? { description } : {}),
  }),
};
