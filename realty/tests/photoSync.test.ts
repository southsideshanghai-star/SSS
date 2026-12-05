import assert from 'node:assert/strict';
import { test } from 'node:test';
import { photoContentType, preparePropertyPhotos, privatePhotoPath, restoreLocalPhotos } from '../src/domain/photoSync';
import { buildDemoData } from '../src/domain/seed';
import { planPush } from '../src/domain/sync';
import { COLUMNS } from '../src/services/syncColumns';

const demo = buildDemoData(new Date('2026-12-03T06:00:00Z'));
const photo = {
  id: 'photo-1',
  originalUri: 'idb://original',
  editedUri: 'file:///device/photos/edit.jpg',
  edits: { rotate: 90, brightness: 1, contrast: 1, sharpen: 0 },
  isCover: true,
};
const property = { ...demo.properties[0], id: 'property-1', isDemo: false, photos: [photo] };
const owner = 'agent-a';
const originalPath = 'agent-a/property-1/photo-1/original/original';
const editedPath = 'agent-a/property-1/photo-1/edited/edit.jpg';

test('в строку объекта попадают приватные пути обеих версий и метаданные, демо пропускается', async () => {
  const demoWithPhoto = { ...demo.properties[0], photos: [photo] };
  const calls: [string, string][] = [];
  const properties = await preparePropertyPhotos([demoWithPhoto, property], owner, async (path, uri) => {
    calls.push([path, uri]);
  });
  assert.deepEqual(calls, [[originalPath, photo.originalUri], [editedPath, photo.editedUri]]);
  const rows = planPush({ ...demo, properties }, owner, COLUMNS).rows.find((t) => t.key === 'properties')!.rows;
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].photos, [{
    ...photo,
    originalUri: `supabase-photo://${originalPath}`,
    editedUri: `supabase-photo://${editedPath}`,
  }]);
  assert.equal(property.photos[0], photo);
  assert.equal(property.photos[0].originalUri, 'idb://original');
});

test('ошибка загрузки оставляет исходные URI, повтор использует те же ключи', async () => {
  const stored = new Set<string>();
  await assert.rejects(preparePropertyPhotos([property], owner, async (path) => {
    if (path === editedPath) throw new Error('сеть недоступна');
    stored.add(path);
  }), /фото 1 \(обработка\): сеть недоступна/);
  assert.deepEqual(property.photos, [photo]);
  assert.deepEqual([...stored], [originalPath]);

  const [remote] = await preparePropertyPhotos([property], owner, async (path) => { stored.add(path); });
  assert.deepEqual([...stored], [originalPath, editedPath]);
  assert.deepEqual(await preparePropertyPhotos([remote], owner, async () => assert.fail('повторная отправка серверного фото')), [remote]);
  await assert.rejects(preparePropertyPhotos([remote], 'agent-b', async () => assert.fail('чужой путь')), /Нет локальной копии/);
});

test('загрузка возвращает доступ к точным локальным копиям, новая обработка имеет отдельный путь', async () => {
  const [remote] = await preparePropertyPhotos([property], owner, async () => {});
  assert.deepEqual(restoreLocalPhotos(remote, property, owner), property);
  assert.deepEqual(restoreLocalPhotos(remote, undefined, owner), remote);
  const newEdit = { ...property, photos: [{ ...photo, editedUri: 'file:///device/photos/new-edit.jpg' }] };
  const [updated] = await preparePropertyPhotos([newEdit], owner, async () => {});
  assert.equal(privatePhotoPath(updated.photos[0].editedUri!), 'agent-a/property-1/photo-1/edited/new-edit.jpg');
  assert.deepEqual(restoreLocalPhotos(updated, property, owner).photos[0], {
    ...updated.photos[0],
    originalUri: photo.originalUri,
  });
});

test('тип определяется по байтам файла независимо от расширения', () => {
  assert.equal(photoContentType(Uint8Array.of(0xff, 0xd8, 0xff)), 'image/jpeg');
  assert.equal(photoContentType(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)), 'image/png');
  assert.equal(photoContentType(Buffer.from('RIFF0000WEBP')), 'image/webp');
  assert.equal(photoContentType(Buffer.concat([Buffer.of(0, 0, 0, 20), Buffer.from('ftypmif10000heic')])), 'image/heic');
  assert.throws(() => photoContentType(Buffer.from('%PDF-')), /JPEG, PNG, HEIC и WebP/);
});
