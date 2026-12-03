// Импорт статистики публикаций: таблица из кабинета площадки (CSV/TSV) или скриншот.
// Распознанные значения показываются для подтверждения — без подтверждения ничего не сохраняется.
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { PLATFORM_INFO, parseStatsTable, parseStatsText, type ImportRow, type Metrics } from '@/domain/listings';
import { propertyLabel } from '@/domain/nlp/parse';
import { uuid } from '@/domain/id';
import { localDate } from '@/domain/time';
import type { Listing, ListingSnapshot } from '@/domain/types';
import { callFunction, isServerConfigured } from '@/services/server';
import { useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Field, H2, Row, Screen, Segmented, T } from '@/ui/kit';
import { toast } from '@/ui/toast';

const SAMPLE = `id;дата;просмотры;избранное;обращения
демо-1001;${localDate()};1290;23;9`;

function matchListing(row: ImportRow, listings: Listing[]): Listing | undefined {
  if (row.externalId) {
    const hit = listings.find((l) => l.externalId && l.externalId === row.externalId);
    if (hit) return hit;
  }
  if (row.url) return listings.find((l) => l.url && (l.url === row.url || (l.externalId && row.url!.includes(l.externalId))));
  return undefined;
}

async function readPicked(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
  const file = (asset as unknown as { file?: Blob }).file;
  if (Platform.OS === 'web' && file) return file.text();
  const r = await fetch(asset.uri);
  return r.text();
}

export default function ImportScreen() {
  const params = useLocalSearchParams<{ listingId?: string }>();
  const listings = useStore((s) => s.listings);
  const properties = useStore((s) => s.properties);
  const update = useStore((s) => s.update);
  const [mode, setMode] = useState<'table' | 'shot'>('table');
  const [text, setText] = useState('');
  const [fallbackListing, setFallbackListing] = useState<string | undefined>(params.listingId);
  const [shotUri, setShotUri] = useState<string>();
  const [shotText, setShotText] = useState('');
  const [metrics, setMetrics] = useState<Metrics>({});
  const [shotDate, setShotDate] = useState(localDate());
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => (text.trim() ? parseStatsTable(text) : null), [text]);
  const rows = (parsed?.rows ?? []).map((r) => ({ row: r, listing: matchListing(r, listings) ?? listings.find((l) => l.id === fallbackListing) }));
  const label = (l?: Listing) => {
    if (!l) return 'не сопоставлено';
    const p = properties.find((x) => x.id === l.propertyId);
    return `${PLATFORM_INFO[l.platform].title} · ${p ? propertyLabel(p) : ''}`;
  };

  const confirmTable = () => {
    const now = new Date().toISOString();
    const snaps: ListingSnapshot[] = rows
      .filter((x) => x.listing)
      .map(({ row, listing }) => ({
        id: uuid(),
        listingId: listing!.id,
        date: row.date ?? localDate(),
        takenAt: now,
        source: 'import_csv',
        status: row.status ?? 'ok',
        views: row.views,
        favorites: row.favorites,
        contacts: row.contacts,
        messages: row.messages,
        confirmedAt: now,
        raw: row.raw,
      }));
    update((s) => ({ ...s, snapshots: [...s.snapshots, ...snaps] }));
    toast(`Сохранено замеров: ${snaps.length}`);
    router.back();
  };

  const pickShot = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, base64: isServerConfigured() });
    if (r.canceled || !r.assets[0]) return;
    setShotUri(r.assets[0].uri);
    if (isServerConfigured()) {
      setBusy(true);
      try {
        const res = await callFunction<{ text: string }>('ocr', { mode: 'listing_stats', imageBase64: r.assets[0].base64, mimeType: r.assets[0].mimeType ?? 'image/jpeg' });
        setShotText(res.text);
        setMetrics(parseStatsText(res.text));
      } catch (e) {
        toast(`Распознавание не удалось: ${(e as Error).message}`);
      } finally {
        setBusy(false);
      }
    }
  };

  const confirmShot = () => {
    if (!fallbackListing) return toast('Выберите публикацию');
    const now = new Date().toISOString();
    update((s) => ({
      ...s,
      snapshots: [...s.snapshots, { id: uuid(), listingId: fallbackListing, date: shotDate, takenAt: now, source: 'screenshot', status: 'ok', ...metrics, confirmedAt: now, raw: shotText || undefined }],
    }));
    toast('Замер со скриншота сохранён');
    router.back();
  };

  return (
    <Screen testID="import-screen">
      <Segmented value={mode} onChange={setMode} options={[{ value: 'table', label: 'Таблица (CSV)' }, { value: 'shot', label: 'Скриншот' }]} />
      <Banner text="Публичного API со статистикой у House.kg и Lalafo нет. Значения берутся из вашего кабинета: выгрузка таблицы или скриншот экрана статистики. Перед сохранением проверьте распознанное." />

      <H2>Публикация (если в данных нет номера объявления)</H2>
      <Row wrap gap={6}>
        {listings.filter((l) => l.status === 'active').map((l) => (
          <Chip key={l.id} label={label(l)} active={fallbackListing === l.id} onPress={() => setFallbackListing(fallbackListing === l.id ? undefined : l.id)} />
        ))}
      </Row>

      {mode === 'table' ? (
        <>
          <Field testID="import-text" label="Вставьте таблицу" value={text} onChangeText={setText} multiline placeholder={SAMPLE} />
          <Row wrap>
            <Btn
              small
              kind="secondary"
              title="Выбрать файл CSV"
              onPress={async () => {
                const r = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/plain', 'text/tab-separated-values', '*/*'] });
                if (r.canceled || !r.assets?.[0]) return;
                setText(await readPicked(r.assets[0]));
              }}
            />
            <Btn small kind="ghost" title="Пример формата" onPress={() => setText(SAMPLE)} />
          </Row>
          <T small faint>Столбцы: номер или ссылка объявления, дата, просмотры, избранное, обращения/звонки, сообщения, статус. Разделитель — запятая, точка с запятой или табуляция.</T>
          {parsed?.errors.map((e) => <Banner key={e} tone="warn" text={e} />)}
          {rows.length ? (
            <Card testID="import-preview">
              <T bold>Проверьте перед сохранением</T>
              {rows.map(({ row, listing }, i) => (
                <View key={i} style={{ paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: C.line }}>
                  <T small style={{ color: listing ? C.text : C.danger }}>{label(listing)}</T>
                  <T small sub>
                    {row.date ?? 'дата не указана → сегодня'} · просм. {row.views ?? '—'} · избр. {row.favorites ?? '—'} · обращ. {row.contacts ?? '—'}
                    {row.messages != null ? ` · сообщ. ${row.messages}` : ''}
                    {row.status === 'removed' ? ' · снято' : ''}
                  </T>
                </View>
              ))}
              {rows.some((x) => !x.listing) ? <T small style={{ color: C.danger }}>Несопоставленные строки не сохранятся — выберите публикацию выше.</T> : null}
              <Btn title={`Подтвердить и сохранить (${rows.filter((x) => x.listing).length})`} onPress={confirmTable} disabled={!rows.some((x) => x.listing)} testID="import-confirm" />
            </Card>
          ) : null}
        </>
      ) : (
        <>
          <Btn kind="secondary" title={shotUri ? 'Выбрать другой скриншот' : 'Выбрать скриншот'} onPress={pickShot} loading={busy} />
          {shotUri ? <Image source={{ uri: shotUri }} style={{ width: '100%', height: 260, borderRadius: 12 }} contentFit="contain" /> : null}
          {!isServerConfigured() ? <T small faint>Распознавание текста выполняется на сервере (не подключён). Введите числа со скриншота вручную или вставьте скопированный текст.</T> : null}
          <Field label="Текст со скриншота" value={shotText} onChangeText={(t) => { setShotText(t); setMetrics(parseStatsText(t)); }} multiline placeholder="Просмотры 1 290  В избранном 23  Обращения 9" />
          <Card>
            <T bold>Распознанные значения — проверьте</T>
            <Field label="Дата замера" value={shotDate} onChangeText={setShotDate} />
            {(['views', 'favorites', 'contacts', 'messages'] as (keyof Metrics)[]).map((k) => (
              <Field
                key={k}
                label={{ views: 'Просмотры', favorites: 'Избранное', contacts: 'Обращения / звонки', messages: 'Сообщения' }[k]}
                keyboardType="numeric"
                value={metrics[k] != null ? String(metrics[k]) : ''}
                onChangeText={(t) => setMetrics({ ...metrics, [k]: t.trim() ? Number(t.replace(/\D/g, '')) : undefined })}
              />
            ))}
            <T small faint>Пустое поле — «нет данных», ноль вводите явно.</T>
            <Btn title="Подтвердить и сохранить" onPress={confirmShot} disabled={!fallbackListing || Object.values(metrics).every((v) => v == null)} />
          </Card>
        </>
      )}
    </Screen>
  );
}
