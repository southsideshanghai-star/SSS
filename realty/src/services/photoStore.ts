// Фото на телефоне: оригиналы копируются в папку документов приложения и не изменяются;
// обработанные версии сохраняются отдельными файлами.
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

function dir(): Directory {
  const d = new Directory(Paths.document, 'photos');
  if (!d.exists) d.create({ intermediates: true });
  return d;
}

const newName = (ext: string) => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.${ext}`;

export async function persistOriginal(uri: string): Promise<string> {
  const ext = (/\.(\w{3,4})(?:\?|$)/.exec(uri)?.[1] ?? 'jpg').toLowerCase();
  const dest = new File(dir(), newName(ext));
  await new File(uri).copy(dest);
  return dest.uri;
}

export async function saveDataUrl(dataUrl: string): Promise<string> {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const f = new File(dir(), newName('jpg'));
  f.create();
  f.write(base64, { encoding: 'base64' });
  return f.uri;
}

export async function readLocalPhoto(uri: string): Promise<ArrayBuffer> {
  if (!uri.startsWith('file://')) throw new Error('Фото сохранено на другом устройстве');
  return new File(uri).arrayBuffer();
}

export async function toDataUrl(uri: string): Promise<string> {
  const b64 = await new File(uri).base64();
  return `data:image/jpeg;base64,${b64}`;
}

export function useDisplayUri(uri?: string): string | undefined {
  return uri;
}

export async function shareOrDownload(dataUrlOrUri: string, _name: string) {
  const uri = dataUrlOrUri.startsWith('data:') ? await saveDataUrl(dataUrlOrUri) : dataUrlOrUri;
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/jpeg' });
}
