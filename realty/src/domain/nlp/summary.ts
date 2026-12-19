// Сводка разговора (звонок или голосовое сообщение): что искал клиент, что обсудили,
// о чём договорились и за кем следующий шаг. Строится по подтверждённому разбору.
import type { ParseResult } from './parse';
import { dueText, localDate } from '../time';
import { formatMoney } from '../money';
import { districtName } from '../geo';

export interface ConversationSummary {
  lookingFor: string[];
  discussed: string[];
  agreed: string[];
  nextStep: string;
  nextStepOwner: 'agent' | 'client' | 'unknown';
}

const CLIENT_ACTION = /(?:^|[\s,.])(?:клиент|клиентка|она|он|они|собственник|собственница)\s+(?:сам[аи]?\s+)?(?:обещал[аи]?\s+)?(перезвонит|позвонит|напишет|отправит|скинет|пришл[её]т|подумает|посоветуется|решит|даст ответ|сообщит)[^.!?]*/i;

export function conversationSummary(r: ParseResult, now: Date): ConversationSummary {
  const today = localDate(now);
  const lookingFor: string[] = [];
  const discussed: string[] = [];
  const agreed: string[] = [];
  for (const f of r.facts) {
    if (!f.accepted && f.kind !== 'suggestion') continue;
    switch (f.kind) {
      case 'budget':
        lookingFor.push(`Бюджет ${[f.min ? `от ${formatMoney(f.min, f.currency)}` : '', f.max ? `до ${formatMoney(f.max, f.currency)}` : ''].filter(Boolean).join(' ')}`);
        break;
      case 'request_prefs':
        lookingFor.push([f.rooms?.length ? `${f.rooms.join(' или ')}-комн.` : '', f.districtIds?.map(districtName).join(', ') ?? ''].filter(Boolean).join(', '));
        break;
      case 'feedback':
        discussed.push(`Отзыв: ${f.sentiment === 'liked' ? 'понравилось' : f.sentiment === 'disliked' ? 'не подошло' : 'понравилось с оговорками'}${f.reasons.length ? ` (${f.reasons.join('; ')})` : ''}`);
        break;
      case 'property_price':
        discussed.push(`Цена объекта: ${formatMoney(f.amount, f.currency)}`);
        break;
      case 'showing':
        discussed.push('Обсудили показ');
        break;
      case 'task':
        agreed.push(`${f.title} — ${dueText(f.due, today)}`);
        break;
      case 'note':
        discussed.push(f.text.length > 160 ? `${f.text.slice(0, 157)}…` : f.text);
        break;
      default:
        break;
    }
  }
  const m = CLIENT_ACTION.exec(r.transcript);
  const firstTask = r.facts.find((f) => f.kind === 'task' && f.accepted);
  let nextStep = 'Следующий шаг не прозвучал — стоит уточнить.';
  let owner: ConversationSummary['nextStepOwner'] = 'unknown';
  if (firstTask && firstTask.kind === 'task') {
    nextStep = `За агентом: ${firstTask.title.charAt(0).toLowerCase()}${firstTask.title.slice(1)} — ${dueText(firstTask.due, today)}`;
    owner = 'agent';
  } else if (m) {
    nextStep = `За клиентом: ${m[0].trim().replace(/[.,]$/, '')}`;
    owner = 'client';
  }
  return { lookingFor: lookingFor.filter(Boolean), discussed, agreed, nextStep, nextStepOwner: owner };
}

export function summaryText(s: ConversationSummary): string {
  return [
    s.lookingFor.length ? `Искал: ${s.lookingFor.join('; ')}` : '',
    s.discussed.length ? `Обсудили: ${s.discussed.join('; ')}` : '',
    s.agreed.length ? `Договорились: ${s.agreed.join('; ')}` : '',
    s.nextStep,
  ]
    .filter(Boolean)
    .join('\n');
}
