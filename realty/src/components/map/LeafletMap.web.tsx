// Карта в браузере: та же страница Leaflet внутри iframe.
import { createElement, forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { leafletHtml, type MapCommand, type MapEvent } from './leafletHtml';

export interface MapHandle {
  send: (cmd: MapCommand) => void;
}

interface Props {
  center: { lat: number; lng: number };
  zoom?: number;
  onEvent: (e: MapEvent) => void;
  height?: number;
}

export const LeafletMap = forwardRef<MapHandle, Props>(function LeafletMap({ center, zoom = 13, onEvent, height }, ref) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const handler = useRef(onEvent);
  handler.current = onEvent;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => leafletHtml(center, zoom), []);
  useImperativeHandle(ref, () => ({
    send: (cmd) => frame.current?.contentWindow?.postMessage(JSON.stringify({ __toMap: true, ...cmd }), '*'),
  }));
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (m && m.__fromMap) handler.current(m as MapEvent);
      } catch {
        /* посторонние сообщения */
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  return (
    <View style={height ? { height } : { flex: 1 }}>
      {createElement('iframe', {
        ref: frame,
        srcDoc: html,
        title: 'Карта',
        'data-testid': 'map-frame',
        style: { border: 0, width: '100%', height: '100%', display: 'block' },
      })}
    </View>
  );
});
