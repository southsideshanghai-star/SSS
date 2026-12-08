import { useEffect, useState } from 'react';
import { privatePhotoPath } from '@/domain/photoSync';
import { toDataUrl, useDisplayUri } from './photoStore';
import { signedUrl, useServerSession } from './server';

export function usePhotoDisplayUri(uri: string): string | undefined {
  const path = privatePhotoPath(uri);
  const local = useDisplayUri(path === undefined ? uri : undefined);
  const userId = useServerSession()?.user.id;
  const [remote, setRemote] = useState<{ path: string; url: string }>();
  useEffect(() => {
    if (!path || !userId || !path.startsWith(`${userId}/`)) return;
    let active = true;
    signedUrl('photos', path).then((url) => {
      if (active && url) setRemote({ path, url });
    }).catch(() => {});
    return () => { active = false; };
  }, [path, userId]);
  if (path === undefined) return local || undefined;
  return userId && path.startsWith(`${userId}/`) && remote?.path === path ? remote.url : undefined;
}

export async function photoToDataUrl(uri: string): Promise<string> {
  const path = privatePhotoPath(uri);
  if (path === undefined) return toDataUrl(uri);
  const url = await signedUrl('photos', path);
  if (!url) throw new Error('Нет доступа к фото в хранилище');
  const response = await fetch(url);
  if (!response.ok) throw new Error('Не удалось загрузить фото из хранилища');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Не удалось прочитать фото'));
    reader.readAsDataURL(blob);
  });
}
