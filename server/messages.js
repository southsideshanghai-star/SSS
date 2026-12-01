// Тексты WhatsApp-сообщений. *жирный*, ~зачёркнутый~ — разметка WhatsApp.
import { formatDateRu, formatDayMonthRu, addDays } from './dates.js';

const when = (s) => `${formatDateRu(s.date)}, ${s.start}–${s.end}`;
const noteLine = (note) => (note ? `\n📝 ${note}` : '');

export function loginCode(code) {
  return `🔐 Код для входа в календарь тренировок: *${code}*\nДействует 10 минут. Никому его не сообщайте.`;
}

/** slots — один или несколько (при повторе каждую неделю) созданных слотов */
export function created(actor, slots, link) {
  const first = slots[0];
  let text = `🏋️ ${actor}: есть время для тренировки\n*${when(first)}*`;
  if (slots.length > 1) {
    text += `\n🔁 каждую неделю, ${slots.length} раз (до ${formatDayMonthRu(slots.at(-1).date)})`;
  }
  text += noteLine(first.note);
  text += `\n\nПодтвердить: ${link}`;
  return text;
}

export function updated(actor, slot, prev, link) {
  if (prev) {
    return (
      `✏️ ${actor}: время тренировки изменено\n` +
      `Было: ~${when(prev)}~\n` +
      `Стало: *${when(slot)}*` +
      noteLine(slot.note) +
      `\n\nПодтвердить: ${link}`
    );
  }
  return `✏️ ${actor}: изменена заметка к тренировке\n*${when(slot)}*${noteLine(slot.note || '(без заметки)')}\n\n${link}`;
}

export function confirmed(actor, slot, link) {
  return `✅ ${actor}: тренировка подтверждена\n*${when(slot)}*${noteLine(slot.note)}\n\nДо встречи в зале! 💪\n${link}`;
}

export function declined(actor, slot, comment, link) {
  return `❌ ${actor}: не получится\n${when(slot)}${comment ? `\n💬 «${comment}»` : ''}\n\n${link}`;
}

export function deleted(actor, slot, wasConfirmed) {
  const title = wasConfirmed ? 'тренировка отменена' : 'свободное время удалено';
  return `🗑 ${actor}: ${title}\n~${when(slot)}~`;
}

export function reminder(slot, names, today, link) {
  const day =
    slot.date === today ? 'сегодня' : slot.date === addDays(today, 1) ? 'завтра' : formatDateRu(slot.date);
  return `⏰ Скоро тренировка!\n*${day}, ${slot.start}–${slot.end}*\n👥 ${names.join(' и ')}${noteLine(slot.note)}\n\n${link}`;
}
