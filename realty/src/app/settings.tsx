// Настройки: город, время отчёта, данные агента для подписей и водяного знака,
// курс валют, подключение сервера, статус интеграций, демо-данные.
import { useState } from 'react';
import { View } from 'react-native';
import { CITIES } from '@/domain/geo';
import { formatDateRu, localDate } from '@/domain/time';
import type { Settings } from '@/domain/types';
import { fetchFx } from '@/services/fx';
import { isServerConfigured } from '@/services/server';
import { getData, useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Field, H2, Row, Screen, Segmented, T } from '@/ui/kit';
import { confirmAsync, copy } from '@/ui/actions';
import { useHasDemo } from '@/ui/hooks';
import { toast } from '@/ui/toast';

type Status = 'on' | 'import' | 'server' | 'owner';
const STATUS: Record<Status, { label: string; tone: 'primary' | 'info' | 'warn' | 'danger' }> = {
  on: { label: 'работает', tone: 'primary' },
  import: { label: 'через импорт', tone: 'info' },
  server: { label: 'нужен сервер', tone: 'warn' },
  owner: { label: 'нужен доступ владельца', tone: 'danger' },
};

export default function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const fx = useStore((s) => s.fx);
  const update = useStore((s) => s.update);
  const setFx = useStore((s) => s.setFx);
  const resetDemo = useStore((s) => s.resetDemo);
  const clearDemo = useStore((s) => s.clearDemo);
  const hasDemo = useHasDemo();
  const [draft, setDraft] = useState<Settings>(settings);
  const [rate, setRate] = useState(String(fx.usdKgs));
  const server = isServerConfigured();
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v });

  const integrations: { name: string; status: Status; note: string }[] = [
    { name: 'Карта (OpenStreetMap, Leaflet)', status: 'on', note: 'Подложка OSM загружается из сети. Для коммерческой нагрузки нужен свой тайл-сервер или ключ провайдера (EXPO_PUBLIC_TILE_URL).' },
    { name: 'Маршрут: 2ГИС, Google, Яндекс', status: 'on', note: 'Открываются ссылкой в приложении карт.' },
    { name: 'Разбор заметок на телефоне', status: 'on', note: 'Правила для русского языка, без сети.' },
    { name: 'Распознавание речи', status: 'on', note: 'В браузере — встроенное распознавание (Chrome, Safari). В приложении — запись + сервер, либо микрофон клавиатуры.' },
    { name: 'Разбор заметок Claude', status: server ? 'on' : 'server', note: 'Edge Function parse-note; ключ Anthropic хранится только в секретах сервера.' },
    { name: 'Расшифровка аудио и звонков', status: server ? 'on' : 'server', note: 'Edge Function transcribe; ключ сервиса распознавания — в секретах сервера.' },
    { name: 'OCR документов и скриншотов', status: server ? 'on' : 'server', note: 'Edge Function ocr; файлы — в закрытом хранилище.' },
    { name: 'Курс НБКР', status: fx.source === 'НБКР' ? 'on' : server ? 'on' : 'server', note: 'На телефоне — напрямую с nbkr.kg; в браузере — через сервер (у НБКР нет CORS).' },
    { name: 'Статистика House.kg', status: 'import', note: 'Публичного API нет. Таблица или скриншот из кабинета; автоматический сбор — только с доступом владельца аккаунта и с соблюдением правил площадки.' },
    { name: 'Статистика Lalafo', status: 'import', note: 'Публичного API нет; статистика объявления есть в кабинете (подробнее — в Pro). Импорт или доступ владельца.' },
    { name: 'Объявления для сравнения (рынок)', status: 'import', note: 'Импорт таблицы объявлений района. Автосбор с площадок требует их разрешения.' },
    { name: 'Синхронизация и закрытое хранилище', status: server ? 'on' : 'server', note: 'Supabase: доступ только к своим записям (RLS), документы и записи звонков — в закрытых бакетах.' },
  ];

  return (
    <Screen testID="settings-screen">
      <H2>Город</H2>
      <Row wrap gap={6}>
        {CITIES.map((c) => (
          <Chip key={c.id} label={c.enabled ? c.name : `${c.name} · скоро`} active={draft.cityId === c.id} onPress={c.enabled ? () => set('cityId', c.id) : () => toast(`${c.name}: районы и ориентиры ещё не заполнены`)} />
        ))}
      </Row>
      <T small faint>Новый город добавляется справочником районов и ориентиров — экраны менять не нужно.</T>

      <H2>Агент</H2>
      <Card>
        <Field label="Имя для подписи" value={draft.agentName} onChangeText={(t) => set('agentName', t)} />
        <Segmented value={draft.agentGender} onChange={(v) => set('agentGender', v)} options={[{ value: 'f', label: 'Я — агент-женщина' }, { value: 'm', label: 'Я — агент-мужчина' }]} />
        <Field label="Телефон" value={draft.agentPhone ?? ''} onChangeText={(t) => set('agentPhone', t || undefined)} keyboardType="phone-pad" />
        <Field label="Водяной знак на фото" value={draft.watermark} onChangeText={(t) => set('watermark', t)} />
        <Field label="Время ежедневного отчёта (Бишкек)" value={draft.reportTime} onChangeText={(t) => set('reportTime', t)} placeholder="09:00" />
        <Segmented value={draft.defaultCurrency} onChange={(v) => set('defaultCurrency', v)} options={[{ value: 'USD', label: 'Цены в $' }, { value: 'KGS', label: 'Цены в сомах' }]} />
      </Card>

      <H2>Курс</H2>
      <Card>
        <T>
          1 $ = {String(fx.usdKgs).replace('.', ',')} сом · {fx.source} · на {formatDateRu(fx.date)}
        </T>
        {fx.source !== 'НБКР' ? <T small style={{ color: C.warn }}>Это не официальный курс. Обновите курс НБКР или введите его вручную с датой.</T> : null}
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
          </View>
          <Btn
            small
            kind="secondary"
            title="Сохранить вручную"
            onPress={() => {
              const v = Number(rate.replace(',', '.'));
              if (!(v > 0)) return toast('Проверьте курс');
              setFx({ usdKgs: v, date: localDate(), source: 'введён вручную' });
            }}
          />
        </Row>
        <Btn
          small
          title="Обновить курс НБКР"
          onPress={async () => {
            const r = await fetchFx();
            if (r) {
              setFx(r);
              setRate(String(r.usdKgs));
              toast(`Курс НБКР на ${formatDateRu(r.date)}: ${r.usdKgs}`);
            } else toast('Не удалось получить курс НБКР. Остаётся сохранённый.');
          }}
        />
      </Card>

      <H2>Сервер</H2>
      <Card>
        <Field label="Адрес проекта Supabase" value={draft.serverUrl ?? ''} onChangeText={(t) => set('serverUrl', t.trim() || undefined)} autoCapitalize="none" placeholder="https://xxxx.supabase.co" />
        <Field label="Публичный ключ (anon)" value={draft.serverAnonKey ?? ''} onChangeText={(t) => set('serverAnonKey', t.trim() || undefined)} autoCapitalize="none" />
        <T small faint>Здесь указывается только публичный ключ. Ключи распознавания речи, Claude и OCR хранятся в секретах сервера и в приложение не попадают.</T>
      </Card>
      <Btn
        title="Сохранить настройки"
        onPress={() => {
          update((s) => ({ ...s, settings: draft }));
          toast('Настройки сохранены');
        }}
        testID="settings-save"
      />

      <H2>Интеграции</H2>
      {integrations.map((i) => (
        <Card key={i.name}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold style={{ flex: 1 }}>{i.name}</T>
            <Chip label={STATUS[i.status].label} tone={STATUS[i.status].tone} />
          </Row>
          <T small sub>{i.note}</T>
        </Card>
      ))}

      <H2>Данные</H2>
      {hasDemo ? <Banner tone="warn" text="Демо-клиенты и объекты помечены «демо» и удаляются отдельно от ваших записей." /> : null}
      <Row wrap>
        <Btn
          kind="secondary"
          title={hasDemo ? 'Обновить демо-данные' : 'Показать демо-данные'}
          onPress={async () => {
            if (await confirmAsync('Демо-данные', 'Демо-записи будут пересозданы. Ваши записи не изменятся.')) {
              resetDemo();
              toast('Демо-данные загружены');
            }
          }}
        />
        {hasDemo ? (
          <Btn
            kind="danger"
            title="Убрать демо-данные"
            testID="clear-demo"
            onPress={async () => {
              if (await confirmAsync('Убрать демо?', 'Удалятся только записи с пометкой «демо».')) {
                clearDemo();
                toast('Демо-данные удалены');
              }
            }}
          />
        ) : null}
      </Row>
      <Btn kind="ghost" title="Скопировать резервную копию (JSON)" onPress={() => copy(JSON.stringify(getData()), 'Резервная копия')} />
    </Screen>
  );
}
