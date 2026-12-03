// Документ сделки: оригинал и распознанные поля рядом, сомнительные символы подсвечены,
// сверка с карточкой (адрес, код объекта, собственник, обременения) с исходным фрагментом.
// В карточку данные попадают только после подтверждения. Отметку «Проверено» ставит человек.
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { DOC_STATUS_TITLE, docTiming, reconcile, type ReconRow } from '@/domain/deals';
import { formatDateRu, humanDateTime, localDate } from '@/domain/time';
import type { DealDocument, ExtractedField } from '@/domain/types';
import { callFunction, currentUserId, isServerConfigured, signedUrl, uploadPrivate } from '@/services/server';
import { useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Empty, Field, H2, Row, Screen, T } from '@/ui/kit';
import { confirmAsync, openUrl } from '@/ui/actions';
import { toast } from '@/ui/toast';

/** Имя файла оригинала в закрытом бакете: documents/<id агента>/<сделка>/<документ>-<время>.<расш.> */
const remoteDocPath = (doc: DealDocument, ext: string) => `${doc.dealId}/${doc.id}-${Date.now()}.${ext}`;

const RECON_STYLE: Record<ReconRow['status'], { label: string; tone: 'primary' | 'danger' | 'warn' | 'info' }> = {
  match: { label: 'совпадает', tone: 'primary' },
  ok: { label: 'ок', tone: 'primary' },
  mismatch: { label: 'расхождение', tone: 'danger' },
  attention: { label: 'проверьте', tone: 'warn' },
  no_card: { label: 'нет в карточке', tone: 'info' },
};

/** Значение с подсветкой сомнительных символов. */
function Doubtful({ f }: { f: ExtractedField }) {
  const set = new Set(f.doubtful ?? []);
  return (
    <Text style={{ fontSize: 15, color: C.text }} selectable>
      {[...f.value].map((ch, i) =>
        set.has(i) ? (
          <Text key={i} style={{ backgroundColor: '#ffe08a', color: C.danger, fontWeight: '800' }}>
            {ch}
          </Text>
        ) : (
          ch
        ),
      )}
    </Text>
  );
}

export default function DocumentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const doc = useStore((s) => s.documents.find((d) => d.id === id));
  const deal = useStore((s) => s.deals.find((d) => d.id === doc?.dealId));
  const property = useStore((s) => s.properties.find((p) => p.id === deal?.propertyId));
  const owner = useStore((s) => s.clients.find((c) => c.id === (property?.ownerClientId ?? deal?.sellerClientId)));
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.update);
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [basisTitle, setBasisTitle] = useState(doc?.legalBasis?.title ?? '');
  const [basisUrl, setBasisUrl] = useState(doc?.legalBasis?.url ?? '');
  const [validDays, setValidDays] = useState(doc?.validDays ? String(doc.validDays) : '');
  const [issued, setIssued] = useState(doc?.issuedAt ?? '');
  const [newField, setNewField] = useState({ label: '', value: '' });
  if (!doc) return <Empty text="Документ не найден." />;
  const today = localDate();
  const timing = docTiming(doc, deal, today);
  const recon = reconcile(doc, property, owner);
  const wide = width >= 700;
  const lowConfidence = (doc.extracted ?? []).filter((f) => f.confidence < 0.6);
  const setDoc = (patch: Partial<DealDocument>) => update((s) => ({ ...s, documents: s.documents.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
  const setField = (name: string, patch: Partial<ExtractedField>) => setDoc({ extracted: (doc.extracted ?? []).map((f) => (f.name === name ? { ...f, ...patch } : f)) });

  const attach = async (from: 'camera' | 'library' | 'file') => {
    let uri: string | undefined;
    let base64: string | undefined | null;
    let mime: string | undefined;
    if (from === 'file') {
      const r = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'] });
      if (r.canceled || !r.assets?.[0]) return;
      uri = r.assets[0].uri;
      mime = r.assets[0].mimeType;
    } else {
      const fn = from === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
      const r = await fn({ mediaTypes: ['images'], quality: 0.9, base64: isServerConfigured() });
      if (r.canceled || !r.assets[0]) return;
      uri = r.assets[0].uri;
      base64 = r.assets[0].base64;
      mime = r.assets[0].mimeType;
    }
    setDoc({ fileUri: uri, receivedAt: doc.receivedAt ?? today, status: doc.status === 'need_request' ? 'received' : doc.status });
    // оригинал — в закрытый бакет documents/<id агента>/…, если агент вошёл в аккаунт
    if (isServerConfigured() && (await currentUserId())) {
      const ext = (mime ?? '').includes('pdf') ? 'pdf' : (mime ?? '').includes('png') ? 'png' : 'jpg';
      uploadPrivate('documents', remoteDocPath(doc, ext), { base64, uri }, mime ?? 'image/jpeg')
        .then((remotePath) => {
          setDoc({ remotePath });
          toast('Оригинал сохранён в закрытом хранилище');
        })
        .catch((e) => toast(`Файл не загружен на сервер: ${(e as Error).message}`));
    }
    if (isServerConfigured() && base64) {
      setBusy(true);
      try {
        const r = await callFunction<{ fields: ExtractedField[] }>('ocr', { mode: 'deal_document', title: doc.title, imageBase64: base64, mimeType: mime ?? 'image/jpeg' });
        setDoc({ extracted: r.fields.map((f) => ({ ...f, confirmed: false })), status: 'needs_check' });
        toast('Поля распознаны — сверьте их с оригиналом');
      } catch (e) {
        toast(`Распознавание не удалось: ${(e as Error).message}`);
      } finally {
        setBusy(false);
      }
    } else if (!isServerConfigured()) {
      toast('Файл прикреплён. Распознавание выполняется на сервере (не подключён) — поля можно ввести вручную.');
    }
  };

  const verify = async () => {
    const unconfirmed = (doc.extracted ?? []).filter((f) => !f.confirmed).length;
    const mismatches = recon.filter((r) => r.status === 'mismatch').length;
    const msg = [unconfirmed ? `Не подтверждено полей: ${unconfirmed}.` : '', mismatches ? `Расхождений с карточкой: ${mismatches}.` : '', `Отметка будет поставлена от имени «${settings.agentName}».`].filter(Boolean).join(' ');
    if (!(await confirmAsync('Отметить «Проверено агентом»?', msg, 'Проверено'))) return;
    setDoc({ status: 'verified', verifiedBy: settings.agentName, verifiedAt: new Date().toISOString() });
    toast('Отмечено как проверенное вами');
  };

  const original = doc.fileUri ? (
    /\.pdf($|\?)/i.test(doc.fileUri) ? (
      <Btn kind="secondary" title="Открыть PDF" onPress={() => openUrl(doc.fileUri!)} />
    ) : (
      <Image source={{ uri: doc.fileUri }} style={{ width: '100%', height: wide ? 520 : 300, borderRadius: 12, backgroundColor: '#eee' }} contentFit="contain" />
    )
  ) : (
    <Card style={{ minHeight: 160, alignItems: 'center', justifyContent: 'center' }}>
      <T sub>{doc.remotePath ? 'Оригинал хранится на сервере' : 'Оригинал не прикреплён'}</T>
      {doc.remotePath ? (
        <Btn
          small
          kind="secondary"
          title="Открыть оригинал (ссылка на 10 минут)"
          onPress={async () => {
            const url = await signedUrl('documents', doc.remotePath!);
            if (url) openUrl(url);
            else toast('Войдите в аккаунт, чтобы открыть файл');
          }}
        />
      ) : null}
      {doc.extracted?.length ? <T small faint>Ниже — фрагменты оригинала, сохранённые при распознавании.</T> : null}
    </Card>
  );

  const fields = (
    <View style={{ gap: 8, flex: 1 }}>
      {(doc.extracted ?? []).map((f) => {
        const r = recon.find((x) => x.field.name === f.name);
        return (
          <Card key={f.name} tone={r?.status === 'mismatch' ? 'danger' : f.confidence < 0.8 ? 'warn' : undefined} testID={`field-${f.name}`}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T small sub>{f.label}</T>
              <T small faint>уверенность {Math.round(f.confidence * 100)}%</T>
            </Row>
            <Doubtful f={f} />
            {f.doubtful?.length ? <T small style={{ color: C.warn }}>Подсвеченные символы распознаны неуверенно — сверьте с оригиналом.</T> : null}
            {f.snippet ? <T small faint>Фрагмент оригинала: «{f.snippet}»</T> : null}
            {r ? (
              <View style={{ gap: 2 }}>
                <Row gap={6}>
                  <Chip label={RECON_STYLE[r.status].label} tone={RECON_STYLE[r.status].tone} />
                  {r.cardValue ? <T small style={{ flex: 1 }}>в карточке: {r.cardValue}</T> : null}
                </Row>
                {r.note ? <T small style={{ color: r.status === 'mismatch' ? C.danger : C.sub }}>{r.note}</T> : null}
              </View>
            ) : null}
            <Field value={f.value} onChangeText={(t) => setField(f.name, { value: t, doubtful: [], confirmed: false })} />
            <Row wrap>
              <Btn small kind={f.confirmed ? 'ghost' : 'secondary'} title={f.confirmed ? '✓ Сверено с оригиналом' : 'Сверено с оригиналом'} onPress={() => setField(f.name, { confirmed: !f.confirmed })} testID={`confirm-${f.name}`} />
              {f.confirmed && f.name === 'address' && property && r?.status !== 'match' ? (
                <Btn
                  small
                  kind="ghost"
                  title="Записать адрес в карточку"
                  onPress={async () => {
                    if (!(await confirmAsync('Заменить адрес в карточке?', `«${property.address ?? '—'}» → «${f.value}»`))) return;
                    update((s) => ({ ...s, properties: s.properties.map((p) => (p.id === property.id ? { ...p, address: f.value.replace(/^г\.\s*Бишкек,\s*/i, ''), updatedAt: new Date().toISOString() } : p)) }));
                    toast('Адрес в карточке обновлён');
                  }}
                />
              ) : null}
            </Row>
          </Card>
        );
      })}
      <Card>
        <T small bold>Добавить поле вручную</T>
        <Field value={newField.label} onChangeText={(t) => setNewField({ ...newField, label: t })} placeholder="Название (например, Адрес)" />
        <Field value={newField.value} onChangeText={(t) => setNewField({ ...newField, value: t })} placeholder="Значение из документа" />
        <Btn
          small
          title="Добавить"
          disabled={!newField.label.trim() || !newField.value.trim()}
          onPress={() => {
            const l = newField.label.trim().toLowerCase();
            const name = /адрес/.test(l) ? 'address' : /код|идентиф/.test(l) ? 'objectId' : /собствен|правообл|владел/.test(l) ? 'owner' : /обремен|огранич|арест|залог/.test(l) ? 'encumbrances' : `f${Date.now()}`;
            setDoc({ extracted: [...(doc.extracted ?? []), { name, label: newField.label.trim(), value: newField.value.trim(), confidence: 1, confirmed: true }] });
            setNewField({ label: '', value: '' });
          }}
        />
      </Card>
    </View>
  );

  return (
    <Screen testID="document-screen">
      <Stack.Screen options={{ title: doc.title }} />
      <Card>
        <T bold style={{ fontSize: 17 }}>{doc.title}</T>
        <Row wrap gap={6}>
          {(['need_request', 'received', 'needs_check'] as DealDocument['status'][]).map((s) => (
            <Chip key={s} label={DOC_STATUS_TITLE[s]} active={doc.status === s} onPress={() => setDoc({ status: s, verifiedBy: undefined, verifiedAt: undefined })} />
          ))}
          {doc.status === 'verified' ? <Chip label={`Проверено: ${doc.verifiedBy} · ${humanDateTime(doc.verifiedAt!, today)}`} tone="primary" /> : null}
        </Row>
        <Row gap={6}>
          <View style={{ flex: 1 }}>
            <Field label="Дата выдачи" value={issued} onChangeText={setIssued} onBlur={() => /^\d{4}-\d{2}-\d{2}$/.test(issued) && setDoc({ issuedAt: issued })} placeholder="ГГГГ-ММ-ДД" />
          </View>
          <View style={{ flex: 1, justifyContent: 'flex-end' }}>
            <T small sub>Получен: {doc.receivedAt ? formatDateRu(doc.receivedAt) : '—'}</T>
          </View>
        </Row>
        {timing.warning ? <Banner tone="danger" text={timing.warning} /> : null}
        <T small faint>{timing.note}</T>
      </Card>

      <Row wrap>
        <Btn small icon="📷" title="Сфотографировать" onPress={() => attach('camera')} loading={busy} />
        <Btn small kind="secondary" title="Из галереи" onPress={() => attach('library')} />
        <Btn small kind="secondary" title="Файл / PDF" onPress={() => attach('file')} />
      </Row>
      <T small faint>Файлы документов хранятся в закрытом хранилище: доступ только у вас{isServerConfigured() ? '' : ' (сейчас — только на этом устройстве, сервер не подключён)'}.</T>
      {lowConfidence.length ? <Banner tone="warn" text={`Плохо читаются: ${lowConfidence.map((f) => f.label).join(', ')}. Переснимите эту часть документа ровно, без бликов и при хорошем свете.`} /> : null}

      <H2>Оригинал и распознанные поля</H2>
      {wide ? (
        <Row style={{ alignItems: 'flex-start' }} gap={12}>
          <View style={{ flex: 1 }}>{original}</View>
          {fields}
        </Row>
      ) : (
        <>
          {original}
          {fields}
        </>
      )}

      <H2>Официальное основание (необязательно)</H2>
      <Card>
        <T small faint>Укажите нормативный акт или официальный источник, если обязательность документа или срок его действия подтверждены. Без основания срок не считается.</T>
        <Field value={basisTitle} onChangeText={setBasisTitle} placeholder="Название документа-основания" />
        <Field value={basisUrl} onChangeText={setBasisUrl} placeholder="Ссылка на официальный источник" autoCapitalize="none" />
        <Field value={validDays} onChangeText={setValidDays} placeholder="Срок действия, дней" keyboardType="numeric" />
        <Btn
          small
          kind="secondary"
          title="Сохранить основание"
          onPress={() => {
            if (!basisTitle.trim()) {
              setDoc({ legalBasis: undefined, validDays: undefined });
              return toast('Основание очищено — срок не учитывается');
            }
            setDoc({ legalBasis: { title: basisTitle.trim(), url: basisUrl.trim() || undefined }, validDays: Number(validDays) || undefined });
            toast('Основание сохранено');
          }}
        />
      </Card>

      <Btn title={doc.status === 'verified' ? 'Проверено агентом ✓' : 'Отметить «Проверено агентом»'} kind={doc.status === 'verified' ? 'ghost' : 'primary'} onPress={verify} disabled={doc.status === 'verified'} testID="doc-verify" />
      <T small faint>Ассистент помогает сверить, но решение о проверке принимаете вы.</T>
    </Screen>
  );
}
