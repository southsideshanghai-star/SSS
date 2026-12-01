// Чтение настроек из переменных окружения (.env).

/** Оставляет только цифры; российское «8XXXXXXXXXX» превращает в «7XXXXXXXXXX». */
export function normalizePhone(input) {
  let digits = String(input ?? '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('8')) digits = '7' + digits.slice(1);
  return digits;
}

export function isValidPhone(phone) {
  return phone.length >= 10 && phone.length <= 15;
}

/** "Алексей:+79001234567, Марина:+79007654321" → [{ name, phone }] */
export function parseUsers(str) {
  const users = String(str ?? '')
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.lastIndexOf(':');
      const name = idx > 0 ? entry.slice(0, idx).trim() : '';
      const phone = idx > 0 ? normalizePhone(entry.slice(idx + 1)) : '';
      if (!name || !isValidPhone(phone)) {
        throw new Error(`USERS: неверная запись «${entry}». Нужен формат Имя:+79001234567`);
      }
      return { name: name.slice(0, 40), phone };
    });
  const seen = new Set();
  for (const u of users) {
    if (seen.has(u.phone)) throw new Error(`USERS: номер +${u.phone} указан дважды`);
    seen.add(u.phone);
  }
  return users;
}

export function loadConfig(env = process.env) {
  const port = Number(env.PORT) || 3000;
  const baseUrl = (env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, '');

  const users = parseUsers(env.USERS);
  if (users.length < 2) {
    throw new Error(
      'Укажите двух пользователей в переменной USERS, например:\n' +
        '  USERS="Алексей:+79001234567,Марина:+79007654321"',
    );
  }

  const timezone = env.TIMEZONE || 'Europe/Moscow';
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    throw new Error(`TIMEZONE: неизвестный часовой пояс «${timezone}» (пример: Europe/Moscow)`);
  }

  const reminder = env.REMINDER_MINUTES;

  return {
    port,
    baseUrl,
    users,
    timezone,
    dbPath: env.DB_PATH || './data/calendar.db',
    secret: env.SESSION_SECRET || '',
    reminderMinutes: reminder === undefined || reminder === '' ? 120 : Math.max(0, Number(reminder) || 0),
    devShowCode: env.DEV_SHOW_CODE === '1',
    secureCookies: baseUrl.startsWith('https://'),
    whatsapp: {
      provider: (env.WHATSAPP_PROVIDER || 'console').trim().toLowerCase(),
      twilio: {
        accountSid: env.TWILIO_ACCOUNT_SID,
        authToken: env.TWILIO_AUTH_TOKEN,
        from: env.TWILIO_WHATSAPP_FROM,
      },
      greenapi: {
        apiUrl: (env.GREENAPI_API_URL || 'https://api.green-api.com').replace(/\/+$/, ''),
        idInstance: env.GREENAPI_ID_INSTANCE,
        apiToken: env.GREENAPI_API_TOKEN,
      },
      meta: {
        phoneNumberId: env.META_PHONE_NUMBER_ID,
        accessToken: env.META_ACCESS_TOKEN,
        apiVersion: env.META_API_VERSION || 'v21.0',
      },
    },
  };
}
