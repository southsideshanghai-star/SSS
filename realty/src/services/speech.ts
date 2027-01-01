// Распознавание речи на телефоне: запись через expo-audio и расшифровка на сервере
// (функция transcribe). Без сервера — подсказка надиктовать текст кнопкой микрофона
// на клавиатуре телефона (системная диктовка iOS/Android).
import { useRef, useState } from 'react';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { callFunctionForm, isServerConfigured } from './server';

export interface SpeechState {
  supported: 'live' | 'record' | 'none';
  listening: boolean;
  interim: string;
  error?: string;
  start: (onText: (t: string) => void) => Promise<void>;
  stop: () => Promise<void>;
}

export function useSpeech(): SpeechState {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string>();
  const cb = useRef<(t: string) => void>(() => {});
  const supported: SpeechState['supported'] = isServerConfigured() ? 'record' : 'none';
  return {
    supported,
    listening,
    interim: listening ? 'Идёт запись…' : '',
    error,
    start: async (onText) => {
      setError(undefined);
      cb.current = onText;
      if (!isServerConfigured()) {
        setError('Расшифровка записи выполняется на сервере, он пока не подключён. Нажмите на поле текста и используйте микрофон на клавиатуре телефона.');
        return;
      }
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError('Нет доступа к микрофону. Разрешите его в настройках телефона.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setListening(true);
    },
    stop: async () => {
      if (!listening) return;
      await recorder.stop();
      setListening(false);
      const uri = recorder.uri;
      if (!uri) return;
      try {
        const form = new FormData();
        form.append('audio', { uri, name: 'note.m4a', type: 'audio/m4a' } as unknown as Blob);
        form.append('language', 'ru');
        const r = await callFunctionForm<{ text: string }>('transcribe', form);
        cb.current(r.text);
      } catch (e) {
        setError(`Не удалось расшифровать запись: ${(e as Error).message}`);
      }
    },
  };
}
