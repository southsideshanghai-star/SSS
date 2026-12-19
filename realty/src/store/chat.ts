// Разговор с ассистентом. Живёт, пока открыто приложение: всё важное после подтверждения
// агентом уже записано в базу, а неподтверждённые предложения не должны всплывать завтра.
import { create } from 'zustand';
import type { AssistantReply } from '@/domain/assistant';
import type { SearchAnswer } from '@/domain/search';

export interface ChatMessage {
  id: string;
  role: 'agent' | 'assistant';
  text: string;
  reply?: AssistantReply;
  /** предложение: ждёт решения агента, сохранено или отменено */
  state?: 'open' | 'saved' | 'canceled';
  /** что сохранено — строки для агента и ссылки */
  outcome?: { lines: string[]; links: { label: string; href: string }[] };
  /** ответ поиска на сервере (с учётом прав доступа) */
  remote?: { summary: string; hits: SearchAnswer['hits'] } | 'loading' | 'error';
  /** разбор уточняется на сервере */
  refining?: boolean;
}

interface ChatState {
  messages: ChatMessage[];
  add: (m: ChatMessage) => void;
  patch: (id: string, p: Partial<ChatMessage>) => void;
  clear: () => void;
}

export const useChat = create<ChatState>()((set) => ({
  messages: [],
  add: (m) => set((s) => ({ messages: [...s.messages, m] })),
  patch: (id, p) => set((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...p } : m)) })),
  clear: () => set({ messages: [] }),
}));

let seq = 0;
export const chatId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;
