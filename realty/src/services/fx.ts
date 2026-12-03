// Курс USD/KGS Национального банка КР. На телефоне — напрямую из XML НБКР,
// в браузере — через серверную функцию fx-rate (сайт НБКР не отдаёт CORS-заголовки).
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { parseNbkrXml } from '@/domain/money';
import { localDate } from '@/domain/time';
import type { FxRate } from '@/domain/types';
import { useStore } from '@/store/store';
import { callFunction, isServerConfigured } from './server';

const NBKR_URL = 'https://www.nbkr.kg/XML/daily.xml';

export async function fetchFx(): Promise<FxRate | null> {
  try {
    if (Platform.OS !== 'web') {
      const res = await fetch(NBKR_URL);
      const rate = parseNbkrXml(await res.text());
      if (rate) return rate;
    }
    if (isServerConfigured()) {
      const r = await callFunction<FxRate>('fx-rate', {});
      if (r?.usdKgs) return r;
    }
  } catch {
    // сеть недоступна — остаётся последний сохранённый курс с его датой
  }
  return null;
}

export function useFxRefresh(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const fx = useStore.getState().fx;
    if (fx.source === 'НБКР' && fx.date === localDate()) return;
    fetchFx().then((r) => r && useStore.getState().setFx(r));
  }, [ready]);
}
