// Обработка фото в браузере: canvas прямо на странице.
import { forwardRef, useImperativeHandle } from 'react';
import { PROCESS_JS, type ProcessOptions } from './processJs';

export interface PhotoWorkerHandle {
  process: (srcDataUrl: string, o: ProcessOptions) => Promise<string>;
}

type W = Window & { __processImage?: (s: string, o: ProcessOptions) => Promise<string> };

function ensure(): W {
  const w = window as W;
  // eslint-disable-next-line no-new-func
  if (!w.__processImage) new Function(PROCESS_JS)();
  return w;
}

export const PhotoWorker = forwardRef<PhotoWorkerHandle>(function PhotoWorker(_props, ref) {
  useImperativeHandle(ref, () => ({ process: (src, o) => ensure().__processImage!(src, o) }));
  return null;
});
