import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { create } from 'zustand';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ToastState {
  text: string | null;
  show: (t: string) => void;
  hide: () => void;
}

export const useToast = create<ToastState>((set) => ({
  text: null,
  show: (text) => set({ text }),
  hide: () => set({ text: null }),
}));

export const toast = (t: string) => useToast.getState().show(t);

export function ToastHost() {
  const { text, hide } = useToast();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(hide, 3500);
    return () => clearTimeout(id);
  }, [text, hide]);
  if (!text) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 8, alignItems: 'center', zIndex: 1000 }}>
      <View testID="toast" style={{ backgroundColor: '#14231f', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14, maxWidth: 520 }}>
        <Text style={{ color: '#fff', fontSize: 14, lineHeight: 19 }}>{text}</Text>
      </View>
    </View>
  );
}
