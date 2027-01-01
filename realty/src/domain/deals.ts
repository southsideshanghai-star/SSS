// Сделка и документы: сверка извлечённых полей с карточкой и контроль дат.
// Обязательность документа и срок его действия не утверждаются, пока у документа
// нет актуального официального основания (legalBasis). Отметку «Проверено» ставит человек.

import type { Client, Deal, DealDocument, ExtractedField, ISODate, Property } from './types';
import { addDays, daysBetween, formatDateRu } from './time';
import { norm } from './geo';

/** Типовой список для подготовки сделки — памятка агента, а не перечень обязательных документов. */
export const DEAL_CHECKLIST = [
  'Технический паспорт',
  'Правоустанавливающий документ продавца',
  'Справка об отсутствии обременений («Кадастр»)',
  'Паспорта сторон',
  'Согласие супруга на продажу',
];

export const DOC_STATUS_TITLE: Record<DealDocument['status'], string> = {
  need_request: 'Нужно запросить',
  received: 'Получено',
  needs_check: 'Требует сверки',
  verified: 'Проверено агентом',
};

export interface ReconRow {
  field: ExtractedField;
  cardValue?: string;
  status: 'match' | 'mismatch' | 'no_card' | 'attention' | 'ok';
  note: string;
}

const numbers = (s: string) => (s.match(/\d+/g) ?? []).map(Number);
const apt = (s: string) => /(?:кв\.?|квартира)\s*(\d+)/i.exec(s)?.[1];
const house = (s: string) => /(?:д\.?|дом)?\s*,?\s*(\d+[а-я]?)\s*(?:,|\s)\s*(?:кв|квартира)/i.exec(s)?.[1] ?? /,\s*(\d+[а-я]?)\b/i.exec(s)?.[1];
const words = (s: string) => norm(s).split(' ').filter((w) => w.length > 2 && !/^\d/.test(w));

export function reconcile(doc: DealDocument, property: Property | undefined, owner: Client | undefined): ReconRow[] {
  return (doc.extracted ?? []).map((f): ReconRow => {
    if (f.name === 'address') {
      const card = property?.address;
      if (!card) return { field: f, status: 'no_card', note: 'В карточке адрес не указан.' };
      const a1 = apt(card);
      const a2 = apt(f.value);
      const h1 = house(card);
      const h2 = house(f.value);
      const streetOk = words(card).some((w) => words(f.value).includes(w));
      if (a1 && a2 && a1 !== a2) return { field: f, cardValue: card, status: 'mismatch', note: `Номер квартиры: в документе ${a2}, в карточке ${a1}.` };
      if (h1 && h2 && h1 !== h2) return { field: f, cardValue: card, status: 'mismatch', note: `Номер дома: в документе ${h2}, в карточке ${h1}.` };
      if (!streetOk) return { field: f, cardValue: card, status: 'mismatch', note: 'Улица в документе и в карточке не совпадает.' };
      const extra = numbers(card).filter((n) => !numbers(f.value).includes(n));
      if (extra.length) return { field: f, cardValue: card, status: 'attention', note: 'Часть номеров из карточки не найдена в документе — сверьте вручную.' };
      return { field: f, cardValue: card, status: 'match', note: 'Совпадает с карточкой.' };
    }
    if (f.name === 'owner') {
      if (!owner?.name) return { field: f, status: 'no_card', note: 'Собственник в карточке не указан.' };
      const w1 = words(owner.name);
      const w2 = words(f.value);
      const common = w1.filter((w) => w2.some((x) => x.startsWith(w.slice(0, Math.max(4, w.length - 2)))));
      if (common.length >= Math.min(2, w1.length)) return { field: f, cardValue: owner.name, status: 'match', note: 'Совпадает с собственником в карточке.' };
      if (common.length) return { field: f, cardValue: owner.name, status: 'attention', note: 'Совпадает только часть ФИО — сверьте с паспортом.' };
      return { field: f, cardValue: owner.name, status: 'mismatch', note: 'ФИО в документе отличается от собственника в карточке.' };
    }
    if (f.name === 'objectId') {
      return { field: f, status: 'no_card', note: 'В карточке код не хранится — сверьте с техническим паспортом.' };
    }
    if (f.name === 'encumbrances') {
      const clean = /не зарегистр|отсутств|нет\b/i.test(f.value);
      return { field: f, status: clean ? 'ok' : 'attention', note: clean ? 'Ограничения не указаны.' : 'В документе есть ограничения — разберите с юристом или нотариусом.' };
    }
    return { field: f, status: 'ok', note: '' };
  });
}

export interface DocTiming {
  expiresAt?: ISODate;
  warning?: string;
  note: string;
  recheckBy?: ISODate;
}

/** Даты документа относительно даты сделки. Срок действия — только с официальным основанием. */
export function docTiming(doc: DealDocument, deal: Deal | undefined, today: ISODate): DocTiming {
  const dealDate = deal?.dealDate;
  if (doc.legalBasis && doc.validDays && doc.issuedAt) {
    const expiresAt = addDays(doc.issuedAt, doc.validDays);
    const warning =
      dealDate && expiresAt < dealDate
        ? `Срок истечёт ${formatDateRu(expiresAt)} — раньше даты сделки. Переполучите документ.`
        : expiresAt < today
          ? `Срок истёк ${formatDateRu(expiresAt)}.`
          : undefined;
    return { expiresAt, warning, note: `Срок действия ${doc.validDays} дн. по основанию: ${doc.legalBasis.title}.`, recheckBy: dealDate ? addDays(dealDate, -1) : undefined };
  }
  const age = doc.issuedAt && dealDate ? daysBetween(doc.issuedAt, dealDate) : undefined;
  return {
    note:
      'Срок действия не указан: нет подтверждённого официального основания. Уточните актуальные требования у нотариуса или в «Кадастре».' +
      (age != null ? ` На дату сделки документу будет ${age} дн.` : ''),
    recheckBy: dealDate && doc.status !== 'need_request' ? addDays(dealDate, -1) : undefined,
  };
}

export function docProgress(docs: DealDocument[]): { verified: number; total: number; needAction: number } {
  return {
    verified: docs.filter((d) => d.status === 'verified').length,
    total: docs.length,
    needAction: docs.filter((d) => d.status === 'need_request' || d.status === 'needs_check').length,
  };
}
