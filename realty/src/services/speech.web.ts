// Распознавание речи в браузере телефона: Web Speech API (Chrome на Android, Safari на iOS).
import { useEffect, useRef, useState } from 'react';
import type { SpeechState } from './speech';

type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function getCtor(): (new () => Rec) | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function useSpeech(): SpeechState {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string>();
  const rec = useRef<Rec | null>(null);
  useEffect(() => () => rec.current?.stop(), []);
  const Ctor = getCtor();
  return {
    supported: Ctor ? 'live' : 'none',
    listening,
    interim,
    error,
    start: async (onText) => {
      setError(undefined);
      if (!Ctor) {
        setError('Этот браузер не распознаёт речь. Нажмите на поле текста и используйте микрофон на клавиатуре телефона.');
        return;
      }
      const r = new Ctor();
      r.lang = 'ru-RU';
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        let fin = '';
        let tmp = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) fin += res[0].transcript;
          else tmp += res[0].transcript;
        }
        if (fin) onText(fin.trim());
        setInterim(tmp);
      };
      r.onerror = (e) => {
        setError(e.error === 'not-allowed' ? 'Нет доступа к микрофону. Разрешите его для этого сайта.' : `Ошибка распознавания: ${e.error}`);
        setListening(false);
      };
      r.onend = () => {
        setListening(false);
        setInterim('');
      };
      rec.current = r;
      r.start();
      setListening(true);
    },
    stop: async () => {
      rec.current?.stop();
      setListening(false);
    },
  };
}
