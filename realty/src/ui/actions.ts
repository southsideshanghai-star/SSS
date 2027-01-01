import { useConfirm } from './confirm';
import { Alert, Linking, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { toast } from './toast';

export async function openUrl(url: string) {
  try {
    if (Platform.OS === 'web') {
      window.open(url, '_blank', 'noopener');
      return;
    }
    await Linking.openURL(url);
  } catch {
    toast('Не удалось открыть ссылку');
  }
}

export async function copy(text: string, what = 'Текст') {
  await Clipboard.setStringAsync(text);
  toast(`${what} скопирован`);
}

export function call(phone?: string) {
  if (!phone) return;
  openUrl(`tel:${phone.replace(/[^\d+]/g, '')}`);
}

export function confirmAsync(title: string, message: string, ok = 'Да'): Promise<boolean> {
  if (Platform.OS === 'web') return useConfirm.getState().ask(title, message, ok);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Отмена', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, onPress: () => resolve(true) },
    ]),
  );
}
