// Обработка фото на телефоне: тот же canvas-код в невидимом WebView.
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import { PROCESS_JS, type ProcessOptions } from './processJs';

const WebViewView = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebView> }>;

export interface PhotoWorkerHandle {
  process: (srcDataUrl: string, o: ProcessOptions) => Promise<string>;
}

const HTML = `<!DOCTYPE html><html><body><script>${PROCESS_JS}
window.__run=function(id,src,o){window.__processImage(src,o).then(function(r){window.ReactNativeWebView.postMessage(JSON.stringify({id:id,ok:true,data:r}))}).catch(function(e){window.ReactNativeWebView.postMessage(JSON.stringify({id:id,ok:false,error:String(e&&e.message||e)}))});};
</script></body></html>`;

export const PhotoWorker = forwardRef<PhotoWorkerHandle>(function PhotoWorker(_props, ref) {
  const web = useRef<WebView>(null);
  const pending = useRef(new Map<string, { resolve: (v: string) => void; reject: (e: Error) => void }>());
  useImperativeHandle(ref, () => ({
    process: (src, o) =>
      new Promise((resolve, reject) => {
        const id = Math.random().toString(36).slice(2);
        pending.current.set(id, { resolve, reject });
        web.current?.injectJavaScript(`window.__run(${JSON.stringify(id)}, ${JSON.stringify(src)}, ${JSON.stringify(o)}); true;`);
      }),
  }));
  return (
    <View style={{ width: 1, height: 1, opacity: 0, position: 'absolute' }} pointerEvents="none">
      <WebViewView
        ref={web}
        originWhitelist={['*']}
        source={{ html: HTML, baseUrl: 'https://realty-assistant.app/' }}
        javaScriptEnabled
        onMessage={(e: WebViewMessageEvent) => {
          try {
            const m = JSON.parse(e.nativeEvent.data) as { id: string; ok: boolean; data?: string; error?: string };
            const p = pending.current.get(m.id);
            if (!p) return;
            pending.current.delete(m.id);
            if (m.ok) p.resolve(m.data!);
            else p.reject(new Error(m.error));
          } catch {
            /* посторонние сообщения */
          }
        }}
      />
    </View>
  );
});
