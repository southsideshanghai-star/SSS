// Лента iCalendar (.ics): подписка из Google Календаря / Apple Календаря на телефоне.
import { zonedToUtc } from './dates.js';

const escapeText = (s) =>
  String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

const stamp = (ms) =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

// RFC 5545: строки не длиннее 75 байт, продолжение начинается с пробела.
function fold(line) {
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > 75) {
      out.push(cur);
      cur = ' ';
      bytes = 1;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
}

export function buildIcs({ slots, usersById, tz, baseUrl, host }) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gym Calendar//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Тренировки',
    `X-WR-TIMEZONE:${tz}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];

  for (const s of slots) {
    const owner = usersById.get(s.owner_id)?.name ?? '?';
    const responder = s.responder_id ? usersById.get(s.responder_id)?.name : null;
    const isConfirmed = s.status === 'confirmed';
    const summary = isConfirmed
      ? `🏋️ Тренировка: ${[owner, responder].filter(Boolean).join(' + ')}`
      : `Свободное время: ${owner} (ждёт подтверждения)`;
    const description = [s.note, `${baseUrl}/?slot=${s.id}`].filter(Boolean).join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:slot-${s.id}@${host}`,
      `DTSTAMP:${stamp(s.updated_at)}`,
      `LAST-MODIFIED:${stamp(s.updated_at)}`,
      `DTSTART:${stamp(zonedToUtc(s.date, s.start_time, tz))}`,
      `DTEND:${stamp(zonedToUtc(s.date, s.end_time, tz))}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(description)}`,
      `URL:${baseUrl}/?slot=${s.id}`,
      `STATUS:${isConfirmed ? 'CONFIRMED' : 'TENTATIVE'}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
