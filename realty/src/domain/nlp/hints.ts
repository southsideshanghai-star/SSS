// Контекст, из которого открыта заметка (карточка клиента, объекта, показ).
// Если в тексте не названо имя — факты привязываются к открытому клиенту/объекту;
// если имя названо и среди кандидатов есть открытый — он выбирается сразу.
import type { ID } from '../types';
import type { ParseResult } from './parse';

export function applyContextHints(
  result: ParseResult,
  hints: { clientId?: ID; clientLabel?: string; propertyId?: ID; propertyLabel?: string },
): ParseResult {
  let mentions = [...result.mentions];
  let facts = [...result.facts];
  const apply = (type: 'client' | 'property', id: ID | undefined, label: string | undefined) => {
    if (!id) return;
    const own = mentions.filter((m) => m.type === type);
    if (own.length) {
      mentions = mentions.map((m) =>
        m.type === type && m.candidates.some((c) => c.id === id) ? { ...m, selectedId: id } : m,
      );
      return;
    }
    const key = `ctx-${type}`;
    mentions.push({
      key,
      type,
      text: type === 'client' ? 'клиент из карточки' : 'объект из карточки',
      start: -1,
      candidates: [{ id, label: label ?? id, score: 1, why: ['заметка открыта из карточки'] }],
      selectedId: id,
    });
    facts = facts.map((f) => {
      if (type === 'client' && !f.clientKey) return { ...f, clientKey: key };
      if (type === 'property' && !f.propertyKey && (f.kind === 'feedback' || f.kind === 'showing' || f.kind === 'property_price' || f.kind === 'note' || f.kind === 'task')) {
        return { ...f, propertyKey: key };
      }
      return f;
    });
  };
  apply('client', hints.clientId, hints.clientLabel);
  apply('property', hints.propertyId, hints.propertyLabel);
  return { ...result, mentions, facts };
}
