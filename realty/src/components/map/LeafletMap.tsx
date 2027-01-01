// Карта на телефоне: Leaflet внутри WebView.
import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

import { leafletHtml, type MapCommand, type MapEvent } from './leafletHtml';

// типы WebView с React 19 разрешаются в never — описываем используемые свойства явно
const WebViewView = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebView> }>;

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
  const web = useRef<WebView>(null);
  // HTML строится один раз: центр меняется командой flyTo
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => leafletHtml(center, zoom), []);
  useImperativeHandle(ref, () => ({
    send: (cmd) => {
      const js = `window.__recv && window.__recv(${JSON.stringify(cmd)}); true;`;
      web.current?.injectJavaScript(js);
    },
  }));
  return (
    <View style={[styles.wrap, height ? { height } : { flex: 1 }]}>
      <WebViewView
        ref={web}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://realty-assistant.app/' }}
        onMessage={(e: WebViewMessageEvent) => {
          try {
            onEvent(JSON.parse(e.nativeEvent.data));
          } catch {
            /* игнорируем посторонние сообщения */
          }
        }}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        style={styles.web}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: '#e9eef0' },
  web: { flex: 1, backgroundColor: '#e9eef0' },
});
