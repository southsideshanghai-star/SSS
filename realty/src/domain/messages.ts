// Черновики сообщений и объявлений. Пишем как внимательный местный агент: коротко,
// по делу, без канцелярита и давления. Объявление собирается только из подтверждённых
// полей карточки — ремонт, вид, документы, торг и согласие собственника не придумываются.

import type { Client, Interaction, Property, Settings } from './types';
import type { DataState } from './state';
import { districtName } from './geo';
import { formatMoney } from './money';
import { daysBetween, localDate } from './time';
import { firstName } from './nlp/tokens';
import { matchingRequests } from './ops';

export type Channel = 'whatsapp' | 'telegram' | 'house_kg' | 'lalafo' | 'instagram';

export const CHANNEL_TITLE: Record<Channel, string> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  house_kg: 'House.kg',
  lalafo: 'Lalafo',
  instagram: 'Instagram',
};

export const BANNED_PHRASES = ['уникальное предложение', 'квартира вашей мечты', 'не упустите', 'спешите', 'только сейчас', 'лучшее предложение'];

function v(s: Settings, f: string, m: string) {
  return s.agentGender === 'f' ? f : m;
}

/** Строка ключевых параметров: «2-комн., 64 м², Асанбай — 82 000 $». */
export function headline(p: Property): string {
  const parts: string[] = [];
  if (p.propertyType === 'квартира' && p.rooms) parts.push(`${p.rooms}-комн. квартира`);
  else parts.push(p.propertyType[0].toUpperCase() + p.propertyType.slice(1));
  if (p.areaTotal) parts.push(`${p.areaTotal} м²`);
  const where = districtName(p.districtId) || p.landmark;
  const head = [parts.join(', '), where].filter(Boolean).join(', ');
  const price = p.price ? ` — ${formatMoney(p.price, p.currency)}${p.dealType === 'rent' ? ' в месяц' : ''}` : '';
  return head + price;
}

/** Подтверждённые факты карточки, по одному на строку. Пустые поля пропускаются. */
export function factLines(p: Property, complexName?: string): string[] {
  const out: string[] = [];
  if (p.floor && p.floorsTotal) out.push(`Этаж: ${p.floor} из ${p.floorsTotal}`);
  else if (p.floor) out.push(`Этаж: ${p.floor}`);
  if (complexName) out.push(`ЖК «${complexName}»`);
  if (p.series) out.push(`Серия: ${p.series}`);
  if (p.condition) out.push(`Состояние: ${p.condition.toLowerCase()}`);
  if (p.areaKitchen) out.push(`Кухня: ${p.areaKitchen} м²`);
  if (p.address) out.push(`Адрес: ${p.address}`);
  else if (p.landmark) out.push(`Ориентир: ${p.landmark}`);
  return out;
}

export function listingDraft(p: Property, channel: Channel, s: Settings, complexName?: string): string {
  const facts = factLines(p, complexName);
  const desc = p.clientText?.trim();
  const contact = s.agentPhone ? `Агент: ${s.agentName}, ${s.agentPhone}` : `Агент: ${s.agentName}`;
  switch (channel) {
    case 'house_kg':
      return [headline(p), '', ...facts, desc ? `\n${desc}` : '', '', contact].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n').trim();
    case 'lalafo':
      return [headline(p), facts.slice(0, 3).join(' · '), desc ?? '', contact].filter(Boolean).join('\n');
    case 'instagram': {
      const tags = ['#Бишкек', p.districtId ? `#${districtName(p.districtId).replace(/[^A-Za-zА-Яа-яЁё0-9]/g, '')}` : '', p.dealType === 'rent' ? '#арендаБишкек' : '#квартираБишкек'].filter(Boolean);
      return [headline(p), facts.slice(0, 2).join(' · '), desc ?? '', 'Подробности — в директ или по телефону.', tags.join(' ')].filter(Boolean).join('\n\n');
    }
    case 'whatsapp':
    case 'telegram':
      return [headline(p), facts.join(', ') + (facts.length ? '.' : ''), desc ?? '', 'Если интересно, покажу в удобное время.'].filter(Boolean).join('\n');
  }
}

function lastFeedback(state: DataState, clientId: string): Interaction | undefined {
  return state.interactions.filter((i) => i.clientId === clientId && i.kind === 'feedback').sort((a, b) => b.at.localeCompare(a.at))[0];
}

function whenWord(at: string, now: Date): string {
  const d = daysBetween(localDate(at), localDate(now));
  if (d === 0) return 'Сегодня';
  if (d === 1) return 'Вчера';
  return 'На показе';
}

/** Сообщение после показа: опирается на последний отзыв и подобранные варианты. */
export function afterShowingMessage(state: DataState, client: Client, now: Date): { text: string; optionIds: string[] } {
  const s = state.settings;
  const name = firstName(client.name || 'Здравствуйте');
  const fb = lastFeedback(state, client.id);
  const reason = fb?.text.match(/«([^»]+)»/)?.[1];
  const shownIds = new Set(state.links.filter((l) => l.clientId === client.id && (l.relation === 'shown' || l.relation === 'rejected')).map((l) => l.propertyId));
  const requests = state.requests.filter((r) => r.clientId === client.id && r.status === 'active');
  const shownProperty = fb?.propertyId ? state.properties.find((p) => p.id === fb.propertyId) : undefined;
  let options = state.properties.filter(
    (p) => !shownIds.has(p.id) && p.status === 'в работе' && requests.some((r) => matchingRequests(p, [r], state).length > 0),
  );
  if (reason && /кухн/i.test(reason) && shownProperty?.areaKitchen) {
    options = options.filter((p) => !p.areaKitchen || p.areaKitchen > shownProperty.areaKitchen!);
  }
  const lines: string[] = [`${name}, добрый день!`];
  if (fb && reason) {
    const want = reasonToWish(reason);
    lines.push(`${whenWord(fb.at, now)} вы сказали, что ${want}.`);
  }
  if (options.length >= 2) {
    const first = options[0];
    lines.push(`${v(s, 'Нашла', 'Нашёл')} ${options.length === 2 ? 'два варианта' : `${options.length} варианта`} в вашем бюджете. Отправить сначала тот, что ${inDistrict(first)}?`);
  } else if (options.length === 1) {
    lines.push(`${v(s, 'Нашла', 'Нашёл')} вариант ${inDistrict(options[0])} в вашем бюджете. Отправить?`);
  } else {
    lines.push(`Подбираю варианты под ваш запрос и напишу, как только появится подходящий.`);
  }
  return { text: [lines[0], lines.slice(1).join(' ')].filter(Boolean).join('\n'), optionIds: options.map((o) => o.id) };
}

function inDistrict(p: Property): string {
  const d = districtName(p.districtId);
  if (!d) return 'первым в списке';
  return /мкр/.test(d) ? `в ${d}` : `в ${prepositional(d)}`;
}

function prepositional(d: string): string {
  if (/й$/.test(d)) return d.slice(0, -1) + 'е'; // Асанбай → Асанбае
  if (/ь$/.test(d)) return d.slice(0, -1) + 'и'; // Магистраль → Магистрали
  if (/а$/.test(d)) return d.slice(0, -1) + 'е';
  if (/[-]\d$/.test(d)) return d; // Восток-5
  if (/[бвгджзклмнпрстфхцчшщ]$/.test(d)) return d + 'е'; // Джал → Джале
  return d;
}

/** «Кухня маленькая» → «нужна кухня побольше». */
export function reasonToWish(reason: string): string {
  const r = reason.toLowerCase();
  if (/кухн[а-я]* маленьк/.test(r)) return 'нужна кухня побольше';
  if (/маленьк/.test(r)) return `${r.replace(/маленьк[а-я]*/, '').trim()} хочется побольше`.trim();
  if (/темн/.test(r)) return 'хочется светлее';
  if (/шумн/.test(r)) return 'важна тишина';
  if (/дорог/.test(r)) return 'цена выше, чем хотелось бы';
  if (/без лифта|пятиэтаж/.test(r)) return 'нужен дом с лифтом';
  return `важно: ${r}`;
}

export function thinkingFollowUp(client: Client, property: Property | undefined, s: Settings): string {
  const name = firstName(client.name);
  const what = property ? headline(property).split(' — ')[0] : 'квартире';
  return `${name}, добрый день! Как вам ${property ? `квартира (${what})` : 'вариант'} после показа? Если остались вопросы, уточню у собственника.`;
}

export function containsBanned(text: string): string[] {
  const n = text.toLowerCase();
  return BANNED_PHRASES.filter((b) => n.includes(b));
}

export function whatsappUrl(phone: string | undefined, text: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function telegramUrl(username: string | undefined, text: string): string {
  if (username) return `https://t.me/${username.replace(/^@/, '')}?text=${encodeURIComponent(text)}`;
  return `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(text)}`;
}
