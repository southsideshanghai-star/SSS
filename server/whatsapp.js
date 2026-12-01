// Отправка сообщений в WhatsApp. Поддерживаются:
//   console  — сообщения только печатаются в лог (для разработки);
//   greenapi — Green-API (https://green-api.com): привязка обычного WhatsApp-номера по QR-коду;
//   twilio   — Twilio WhatsApp API;
//   meta     — официальный WhatsApp Cloud API от Meta.

const TIMEOUT_MS = 10_000;

function required(obj, keys, provider) {
  const missing = keys.filter(([key]) => !obj[key]).map(([, env]) => env);
  if (missing.length) {
    throw new Error(`WHATSAPP_PROVIDER=${provider}: не заданы переменные ${missing.join(', ')}`);
  }
}

async function checkResponse(res, name) {
  if (res.ok) return res;
  const body = await res.text().catch(() => '');
  throw new Error(`${name} ответил ${res.status}: ${body.slice(0, 300)}`);
}

export function createWhatsApp(cfg, log = console) {
  const provider = cfg.provider;
  const outbox = []; // последние сообщения (удобно для тестов и отладки)

  let transport;
  switch (provider) {
    case 'console':
      transport = null;
      break;

    case 'greenapi': {
      const g = cfg.greenapi;
      required(g, [['idInstance', 'GREENAPI_ID_INSTANCE'], ['apiToken', 'GREENAPI_API_TOKEN']], provider);
      transport = async (phone, text) => {
        const url = `${g.apiUrl}/waInstance${g.idInstance}/sendMessage/${g.apiToken}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId: `${phone}@c.us`, message: text }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        await checkResponse(res, 'Green-API');
      };
      break;
    }

    case 'twilio': {
      const t = cfg.twilio;
      required(
        t,
        [
          ['accountSid', 'TWILIO_ACCOUNT_SID'],
          ['authToken', 'TWILIO_AUTH_TOKEN'],
          ['from', 'TWILIO_WHATSAPP_FROM'],
        ],
        provider,
      );
      const from = '+' + String(t.from).replace(/\D/g, '');
      const auth = 'Basic ' + Buffer.from(`${t.accountSid}:${t.authToken}`).toString('base64');
      transport = async (phone, text) => {
        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${t.accountSid}/Messages.json`, {
          method: 'POST',
          headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ From: `whatsapp:${from}`, To: `whatsapp:+${phone}`, Body: text }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        await checkResponse(res, 'Twilio');
      };
      break;
    }

    case 'meta': {
      const m = cfg.meta;
      required(
        m,
        [
          ['phoneNumberId', 'META_PHONE_NUMBER_ID'],
          ['accessToken', 'META_ACCESS_TOKEN'],
        ],
        provider,
      );
      transport = async (phone, text) => {
        const res = await fetch(`https://graph.facebook.com/${m.apiVersion}/${m.phoneNumberId}/messages`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${m.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: phone,
            type: 'text',
            text: { body: text, preview_url: true },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        await checkResponse(res, 'WhatsApp Cloud API');
      };
      break;
    }

    default:
      throw new Error(`Неизвестный WHATSAPP_PROVIDER="${provider}". Допустимо: console, greenapi, twilio, meta`);
  }

  return {
    provider,
    /** true — сообщения реально уходят в WhatsApp */
    live: Boolean(transport),
    outbox,
    async send(phone, text) {
      outbox.push({ phone, text, at: Date.now() });
      if (outbox.length > 100) outbox.shift();
      if (!transport) {
        log.info(`\n[WhatsApp → +${phone}]\n${text}\n`);
        return;
      }
      await transport(phone, text);
    },
  };
}
