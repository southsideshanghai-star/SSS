// Фото в браузере хранятся в IndexedDB (localStorage для изображений слишком мал).
// В состоянии приложения — только ссылки вида idb://<id>.
import { useEffect, useState } from 'react';

const DB = 'realty-photos';
const STORE = 'files';

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function put(key: string, blob: Blob) {
  const d = await db();
  await new Promise<void>((res, rej) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(blob, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function get(key: string): Promise<Blob | undefined> {
  const d = await db();
  return new Promise((res, rej) => {
    const r = d.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => res(r.result as Blob | undefined);
    r.onerror = () => rej(r.error);
  });
}

const newKey = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export async function persistOriginal(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  const key = newKey();
  await put(key, blob);
  return `idb://${key}`;
}

export async function saveDataUrl(dataUrl: string): Promise<string> {
  return persistOriginal(dataUrl);
}

const urlCache = new Map<string, string>();

export async function displayUri(uri: string): Promise<string> {
  if (!uri.startsWith('idb://')) return uri;
  const hit = urlCache.get(uri);
  if (hit) return hit;
  const blob = await get(uri.slice(6));
  if (!blob) return '';
  const u = URL.createObjectURL(blob);
  urlCache.set(uri, u);
  return u;
}

export async function readLocalPhoto(uri: string): Promise<ArrayBuffer> {
  if (!uri.startsWith('idb://')) throw new Error('Фото сохранено на другом устройстве');
  const blob = await get(uri.slice(6));
  if (!blob) throw new Error('Локальный файл фото не найден');
  return blob.arrayBuffer();
}

export async function toDataUrl(uri: string): Promise<string> {
  const src = uri.startsWith('idb://') ? await get(uri.slice(6)) : await (await fetch(uri)).blob();
  if (!src) throw new Error('Файл не найден');
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result));
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(src);
  });
}

export function useDisplayUri(uri?: string): string | undefined {
  const [u, setU] = useState<string | undefined>(uri && !uri.startsWith('idb://') ? uri : undefined);
  useEffect(() => {
    let alive = true;
    if (uri) displayUri(uri).then((x) => alive && setU(x));
    return () => {
      alive = false;
    };
  }, [uri]);
  return u;
}

export async function shareOrDownload(dataUrl: string, name: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = name;
  a.click();
}
