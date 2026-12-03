// Окно подтверждения внутри приложения для браузера: window.confirm в некоторых окнах
// (встроенные страницы, PWA) запрещён или выглядит чужеродно. На телефоне — системный Alert.
import { Modal, Pressable, Text, View } from 'react-native';
import { create } from 'zustand';
import { C } from './kit';

interface ConfirmState {
  req: { title: string; message: string; ok: string; resolve: (v: boolean) => void } | null;
  ask: (title: string, message: string, ok: string) => Promise<boolean>;
  close: (v: boolean) => void;
}

export const useConfirm = create<ConfirmState>((set, get) => ({
  req: null,
  ask: (title, message, ok) =>
    new Promise<boolean>((resolve) => {
      get().req?.resolve(false);
      set({ req: { title, message, ok, resolve } });
    }),
  close: (v) => {
    get().req?.resolve(v);
    set({ req: null });
  },
}));

export function ConfirmHost() {
  const { req, close } = useConfirm();
  if (!req) return null;
  return (
    <Modal transparent animationType="fade" onRequestClose={() => close(false)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(10,20,18,0.45)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <View testID="confirm-dialog" accessibilityRole="alert" style={{ backgroundColor: '#fff', borderRadius: 18, padding: 20, width: '100%', maxWidth: 420, gap: 10 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{req.title}</Text>
          {req.message ? <Text style={{ fontSize: 15, lineHeight: 21, color: C.text }}>{req.message}</Text> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            <Pressable testID="confirm-cancel" onPress={() => close(false)} style={{ paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 }}>
              <Text style={{ fontSize: 15, color: C.primaryDark, fontWeight: '600' }}>Отмена</Text>
            </Pressable>
            <Pressable testID="confirm-ok" onPress={() => close(true)} style={{ paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: C.primary }}>
              <Text style={{ fontSize: 15, color: '#fff', fontWeight: '700' }}>{req.ok}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
