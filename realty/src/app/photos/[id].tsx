// Фото объекта: оригиналы не изменяются; обработанная версия хранится отдельно.
// Выбор обложки, поворот и выравнивание, кадрирование, лёгкие яркость и резкость,
// водяной знак и подпись (только при экспорте), просмотр в размере миниатюры.
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PhotoWorker, type PhotoWorkerHandle } from '@/components/photo/PhotoWorker';
import type { ProcessOptions } from '@/components/photo/processJs';
import { uuid } from '@/domain/id';
import { privatePhotoPath } from '@/domain/photoSync';
import type { Photo, PhotoEdits } from '@/domain/types';
import { persistOriginal, saveDataUrl, shareOrDownload } from '@/services/photoStore';
import { photoToDataUrl, usePhotoDisplayUri } from '@/services/privatePhoto';
import { useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Empty, Field, H2, Row, Screen, T } from '@/ui/kit';
import { confirmAsync } from '@/ui/actions';
import { toast } from '@/ui/toast';

const DEFAULT_EDITS: PhotoEdits = { rotate: 0, brightness: 1, contrast: 1, sharpen: 0 };
const ASPECTS: { label: string; r?: number }[] = [{ label: 'Без обрезки' }, { label: '4:3', r: 4 / 3 }, { label: '3:2', r: 3 / 2 }, { label: '1:1', r: 1 }, { label: '16:9', r: 16 / 9 }];

function Thumb({ photo, selected, onPress }: { photo: Photo; selected: boolean; onPress: () => void }) {
  const reference = photo.editedUri ?? photo.originalUri;
  const uri = usePhotoDisplayUri(reference);
  return (
    <Pressable onPress={onPress} testID={`photo-thumb-${photo.id}`} style={{ width: 104, height: 78, borderRadius: 10, overflow: 'hidden', borderWidth: selected ? 3 : 1, borderColor: selected ? C.primary : C.line, backgroundColor: '#ddd' }}>
      {uri ? <Image source={{ uri }} cachePolicy={privatePhotoPath(reference) === undefined ? undefined : 'none'} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
      {photo.isCover ? (
        <View style={{ position: 'absolute', left: 4, top: 4, backgroundColor: C.primary, borderRadius: 6, paddingHorizontal: 5 }}>
          <T small style={{ color: '#fff', fontSize: 11 }}>обложка</T>
        </View>
      ) : null}
      {photo.editedUri ? (
        <View style={{ position: 'absolute', right: 4, bottom: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 6, paddingHorizontal: 5 }}>
          <T small style={{ color: '#fff', fontSize: 11 }}>обработано</T>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Кадр по центру с заданным соотношением сторон (доли исходного изображения после поворота). */
function centerCrop(ratio: number | undefined, w: number, h: number): PhotoEdits['crop'] {
  if (!ratio || !w || !h) return undefined;
  const cur = w / h;
  if (Math.abs(cur - ratio) < 0.01) return undefined;
  if (cur > ratio) {
    const nw = (h * ratio) / w;
    return { x: (1 - nw) / 2, y: 0, w: nw, h: 1 };
  }
  const nh = w / ratio / h;
  return { x: 0, y: (1 - nh) / 2, w: 1, h: nh };
}

export default function PhotosScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useStore((s) => s.properties.find((x) => x.id === id));
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.update);
  const worker = useRef<PhotoWorkerHandle>(null);
  const [sel, setSel] = useState<string | undefined>(p?.photos.find((x) => x.isCover)?.id ?? p?.photos[0]?.id);
  const photo = p?.photos.find((x) => x.id === sel);
  const [edits, setEdits] = useState<PhotoEdits>(photo?.edits ?? DEFAULT_EDITS);
  const [aspect, setAspect] = useState<number | undefined>();
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [watermark, setWatermark] = useState(true);
  const [caption, setCaption] = useState('');
  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState(false);
  const srcCache = useRef(new Map<string, string>());

  // смена выбранного фото сбрасывает несохранённые настройки
  const select = (id: string | undefined) => {
    if (id === sel) return;
    setSel(id);
    setEdits(p?.photos.find((x) => x.id === id)?.edits ?? DEFAULT_EDITS);
    setAspect(undefined);
    setPreview(undefined);
  };

  const source = async (ph: Photo) => {
    const hit = srcCache.current.get(ph.originalUri);
    if (hit) return hit;
    const d = await photoToDataUrl(ph.originalUri);
    if (privatePhotoPath(ph.originalUri) === undefined) srcCache.current.set(ph.originalUri, d);
    return d;
  };
  const opts = (withMarks: boolean): ProcessOptions => ({
    ...edits,
    crop: centerCrop(aspect, Math.abs(Math.round(edits.rotate / 90)) % 2 ? dims.h : dims.w, Math.abs(Math.round(edits.rotate / 90)) % 2 ? dims.w : dims.h) ?? edits.crop,
    watermark: withMarks && watermark ? settings.watermark : undefined,
    caption: withMarks && caption.trim() ? caption.trim() : undefined,
  });

  // предпросмотр с задержкой, чтобы не пересчитывать на каждое нажатие
  useEffect(() => {
    if (!photo) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const src = await source(photo);
        if (!dims.w) {
          await new Promise<void>((res) => Image.loadAsync(src).then((r) => { setDims({ w: r.width, h: r.height }); res(); }).catch(() => res()));
        }
        const out = await worker.current?.process(src, opts(true));
        if (alive && out) setPreview(out);
      } catch (e) {
        if (alive) toast(`Не удалось обработать: ${(e as Error).message}`);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [photo?.id, photo?.originalUri, edits, aspect, watermark, caption, dims.w]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!p) return <Empty text="Объект не найден." />;

  const setPhotos = (fn: (ph: Photo[]) => Photo[]) => update((s) => ({ ...s, properties: s.properties.map((x) => (x.id === id ? { ...x, photos: fn(x.photos), updatedAt: new Date().toISOString() } : x)) }));

  const add = async (camera: boolean) => {
    const r = camera ? await ImagePicker.launchCameraAsync({ quality: 1 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1 });
    if (r.canceled) return;
    setBusy(true);
    const added: Photo[] = [];
    for (const a of r.assets) added.push({ id: uuid(), originalUri: await persistOriginal(a.uri) });
    setPhotos((ph) => {
      const next = [...ph, ...added];
      if (!next.some((x) => x.isCover) && next[0]) next[0] = { ...next[0], isCover: true };
      return next;
    });
    select(added[0]?.id);
    setBusy(false);
    toast(`Добавлено фото: ${added.length}. Оригиналы сохранены без изменений.`);
  };

  const saveEdited = async () => {
    if (!photo) return;
    setBusy(true);
    try {
      const out = await worker.current!.process(await source(photo), opts(false));
      const uri = await saveDataUrl(out);
      const e = { ...edits, crop: opts(false).crop };
      setPhotos((ph) => ph.map((x) => (x.id === photo.id ? { ...x, editedUri: uri, edits: e } : x)));
      toast('Обработанная версия сохранена, оригинал не изменён');
    } catch (e) {
      toast(`Не удалось сохранить обработку: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const exportPhoto = async (withMarks: boolean) => {
    if (!photo) return;
    try {
      const out = await worker.current!.process(await source(photo), opts(withMarks));
      await shareOrDownload(out, `${withMarks ? 'foto-podpis' : 'foto-chistoe'}-${photo.id.slice(0, 6)}.jpg`);
    } catch (e) {
      toast(`Не удалось экспортировать фото: ${(e as Error).message}`);
    }
  };

  const step = (k: keyof PhotoEdits, d: number, min: number, max: number) => setEdits({ ...edits, [k]: Math.round(Math.min(max, Math.max(min, (edits[k] as number) + d)) * 100) / 100 });

  return (
    <Screen testID="photos-screen">
      <PhotoWorker ref={worker} />
      <Row wrap>
        <Btn icon="🖼" title="Добавить из галереи" onPress={() => add(false)} loading={busy} />
        <Btn kind="secondary" icon="📷" title="Снять" onPress={() => add(true)} />
      </Row>
      {p.photos.length ? (
        <Row wrap gap={8}>
          {p.photos.map((ph) => (
            <Thumb key={ph.id} photo={ph} selected={ph.id === sel} onPress={() => select(ph.id)} />
          ))}
        </Row>
      ) : (
        <Empty text="Фото пока нет. Оригиналы хранятся без изменений, правки — в отдельной копии." />
      )}

      {photo ? (
        <>
          <H2>Предпросмотр</H2>
          {preview ? <Image source={{ uri: preview }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: '#eee' }} contentFit="contain" /> : <Card><T sub>Готовлю предпросмотр…</T></Card>}
          {preview ? (
            <Card>
              <T small sub>Так фото выглядит маленькой миниатюрой в ленте объявлений на телефоне:</T>
              <Row gap={12} style={{ alignItems: 'flex-end' }}>
                <Image source={{ uri: preview }} style={{ width: 120, height: 90, borderRadius: 6 }} contentFit="cover" />
                <Image source={{ uri: preview }} style={{ width: 88, height: 66, borderRadius: 6 }} contentFit="cover" />
              </Row>
            </Card>
          ) : null}

          <Card>
            <T small bold>Поворот и горизонт</T>
            <Row wrap gap={6}>
              <Chip label="⟲ 90°" onPress={() => step('rotate', -90, -360, 360)} />
              <Chip label="⟳ 90°" onPress={() => step('rotate', 90, -360, 360)} />
              <Chip label="−1°" onPress={() => step('rotate', -1, -365, 365)} />
              <Chip label="+1°" onPress={() => step('rotate', 1, -365, 365)} />
              <T small sub>{edits.rotate}°</T>
            </Row>
            <T small bold>Кадр</T>
            <Row wrap gap={6}>
              {ASPECTS.map((a) => (
                <Chip key={a.label} label={a.label} active={aspect === a.r} onPress={() => setAspect(a.r)} />
              ))}
            </Row>
            <T small bold>Свет и чёткость (в пределах, честных к фото)</T>
            <Row wrap gap={6}>
              <Chip label="Ярче" onPress={() => step('brightness', 0.05, 0.85, 1.15)} />
              <Chip label="Темнее" onPress={() => step('brightness', -0.05, 0.85, 1.15)} />
              <Chip label="Контраст +" onPress={() => step('contrast', 0.05, 0.9, 1.1)} />
              <Chip label="Контраст −" onPress={() => step('contrast', -0.05, 0.9, 1.1)} />
              <Chip label={edits.sharpen ? `Резкость ${Math.round(edits.sharpen * 100)}%` : 'Резкость'} active={edits.sharpen > 0} onPress={() => setEdits({ ...edits, sharpen: edits.sharpen >= 0.6 ? 0 : Math.round((edits.sharpen + 0.3) * 10) / 10 })} />
            </Row>
            <T small faint>
              Яркость {Math.round((edits.brightness - 1) * 100)}% · контраст {Math.round((edits.contrast - 1) * 100)}%. Пределы ограничены, чтобы фото честно передавало состояние и размер.
            </T>
            <Btn small kind="ghost" title="Сбросить правки" onPress={() => { setEdits(DEFAULT_EDITS); setAspect(undefined); }} />
          </Card>

          <Card>
            <T small bold>Водяной знак и подпись (только для экспорта)</T>
            <Row wrap gap={6}>
              <Chip label={watermark ? `Водяной знак: ${settings.watermark}` : 'Без водяного знака'} active={watermark} onPress={() => setWatermark((v) => !v)} />
            </Row>
            <Field value={caption} onChangeText={setCaption} placeholder="Подпись на фото (необязательно), напр. «Кухня 9 м²»" />
            <T small faint>Правила площадок о водяных знаках и контактах на фото меняются. Перед публикацией сверьтесь с текущими правилами House.kg и Lalafo; если сомневаетесь — используйте чистый экспорт.</T>
          </Card>

          <Row wrap>
            <Btn title="Сохранить обработку" onPress={saveEdited} loading={busy} />
            <Btn kind="secondary" title={photo.isCover ? 'Это обложка' : 'Сделать обложкой'} disabled={photo.isCover} onPress={() => setPhotos((ph) => ph.map((x) => ({ ...x, isCover: x.id === photo.id })))} />
          </Row>
          <Row wrap>
            <Btn small kind="secondary" title="Экспорт: чистое фото" onPress={() => exportPhoto(false)} />
            <Btn small kind="secondary" title="Экспорт: с водяным знаком" onPress={() => exportPhoto(true)} />
            {photo.editedUri ? <Btn small kind="ghost" title="Вернуть оригинал" onPress={() => setPhotos((ph) => ph.map((x) => (x.id === photo.id ? { ...x, editedUri: undefined, edits: undefined } : x)))} /> : null}
            <Btn
              small
              kind="ghost"
              title="Удалить фото"
              onPress={async () => {
                if (!(await confirmAsync('Удалить фото?', 'Оригинал и обработанная версия будут удалены из карточки.'))) return;
                setPhotos((ph) => ph.filter((x) => x.id !== photo.id));
                select(undefined);
              }}
            />
          </Row>
          <Banner text="Оригинал хранится без изменений. Обработка не скрывает дефекты и не меняет пропорции помещения." />
        </>
      ) : null}
    </Screen>
  );
}
