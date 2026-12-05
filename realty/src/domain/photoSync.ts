import type { Photo, Property } from './types';

// The URI is an internal reference. Only the object key is sent to Storage.
const PRIVATE = 'supabase-photo://';
export const privatePhotoPath = (uri: string) => uri.startsWith(PRIVATE) ? uri.slice(PRIVATE.length) : undefined;

const isLocal = (uri: string) => /^(file|idb):\/\//.test(uri);

function objectPath(owner: string, property: string, photo: string, variant: string, uri: string): string {
  // Each saved edit has its own immutable file name. A retry targets the same
  // object, while a new edit cannot overwrite an object referenced by an older row.
  const file = uri.slice(uri.lastIndexOf('/') + 1);
  return [owner, property, photo, variant, file].map(encodeURIComponent).join('/');
}

type Upload = (path: string, uri: string) => Promise<void>;

export async function preparePropertyPhotos(properties: Property[], owner: string, upload: Upload): Promise<Property[]> {
  const result: Property[] = [];
  for (const property of properties) {
    if (property.isDemo || !property.photos.length) {
      result.push(property);
      continue;
    }
    const photos: Photo[] = [];
    for (const photo of property.photos) {
      const prepare = async (uri: string, variant: string) => {
        try {
          const path = privatePhotoPath(uri);
          if (path?.startsWith(`${owner}/`)) return uri;
          if (!isLocal(uri)) throw new Error('Нет локальной копии фото для этого аккаунта');
          const target = objectPath(owner, property.id, photo.id, variant, uri);
          await upload(target, uri);
          return PRIVATE + target;
        } catch (error) {
          const reason = error && typeof error === 'object' && 'message' in error ? error.message : String(error);
          throw new Error(`Объект «${property.address || property.id}», фото ${photos.length + 1} (${variant === 'original' ? 'оригинал' : 'обработка'}): ${reason}`);
        }
      };
      photos.push({
        ...photo,
        originalUri: await prepare(photo.originalUri, 'original'),
        editedUri: photo.editedUri ? await prepare(photo.editedUri, 'edited') : undefined,
      });
    }
    result.push({ ...property, photos });
  }
  return result;
}

/** Keep the offline copy when the incoming row points to that exact file version. */
export function restoreLocalPhotos(incoming: Property, local: Property | undefined, owner: string): Property {
  if (!local || local.isDemo) return incoming;
  const byId = new Map(local.photos.map((photo) => [photo.id, photo]));
  return {
    ...incoming,
    photos: incoming.photos.map((photo) => {
      const previous = byId.get(photo.id);
      const restore = (uri: string | undefined, localUri: string | undefined, variant: string) =>
        uri && localUri && isLocal(localUri) && privatePhotoPath(uri) === objectPath(owner, incoming.id, photo.id, variant, localUri) ? localUri : uri;
      return {
        ...photo,
        originalUri: restore(photo.originalUri, previous?.originalUri, 'original') ?? photo.originalUri,
        editedUri: restore(photo.editedUri, previous?.editedUri, 'edited'),
      };
    }),
  };
}

export function photoContentType(bytes: Uint8Array): string {
  const matches = (offset: number, signature: number[]) => signature.every((byte, i) => bytes[offset + i] === byte);
  if (matches(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (matches(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  const ascii = (offset: number, end: number) => String.fromCharCode(...bytes.subarray(offset, end));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp') {
    const boxSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
    const brands = ['heic', 'heix', 'hevc', 'hevx'];
    if (brands.includes(ascii(8, 12))) return 'image/heic';
    for (let i = 16; i + 4 <= Math.min(boxSize, bytes.length); i += 4) {
      if (brands.includes(ascii(i, i + 4))) return 'image/heic';
    }
  }
  throw new Error('Поддерживаются фото JPEG, PNG, HEIC и WebP');
}
