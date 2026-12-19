// Курс USD/KGS Национального банка КР на сегодня. Курс кэшируется в таблице fx_rates,
// так что НБКР опрашивается не чаще раза в день. Вызывается приложением и по расписанию (pg_cron).
import { bishkekDate, handler, HttpError, json, serviceClient } from '../_shared/http.ts';

const NBKR_URL = 'https://www.nbkr.kg/XML/daily.xml';

function parseNbkr(xml: string): { date: string; usdKgs: number } | null {
  const dm = /Date="(\d{2})\.(\d{2})\.(\d{4})"/.exec(xml);
  const block = /<Currency\s+ISOCode="USD"[^>]*>([\s\S]*?)<\/Currency>/i.exec(xml)?.[1];
  if (!dm || !block) return null;
  const nominal = Number(/<Nominal>\s*(\d+)\s*<\/Nominal>/i.exec(block)?.[1] ?? 1) || 1;
  const value = Number((/<Value>\s*([\d.,]+)\s*<\/Value>/i.exec(block)?.[1] ?? '').replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return { date: `${dm[3]}-${dm[2]}-${dm[1]}`, usdKgs: Math.round((value / nominal) * 10000) / 10000 };
}

Deno.serve(handler(async () => {
  const db = serviceClient();
  const today = bishkekDate(new Date());
  const cached = await db.from('fx_rates').select('date, usd_kgs, source').eq('date', today).maybeSingle();
  if (cached.data) return json({ date: cached.data.date, usdKgs: Number(cached.data.usd_kgs), source: cached.data.source });

  const res = await fetch(NBKR_URL, { headers: { Accept: 'application/xml' } });
  if (!res.ok) throw new HttpError(502, 'Сайт НБКР недоступен', 'upstream');
  const rate = parseNbkr(await res.text());
  if (!rate) throw new HttpError(502, 'Не удалось прочитать курс НБКР', 'parse');
  // НБКР публикует курс с датой, на которую он установлен — её и сохраняем
  await db.from('fx_rates').upsert({ date: rate.date, usd_kgs: rate.usdKgs, source: 'НБКР', fetched_at: new Date().toISOString() });
  return json({ date: rate.date, usdKgs: rate.usdKgs, source: 'НБКР' });
}));
