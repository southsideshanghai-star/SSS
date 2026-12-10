import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useStore } from '@/store/store';
import { C } from '@/ui/kit';
import { ToastHost } from '@/ui/toast';
import { ConfirmHost } from '@/ui/confirm';
import { useFxRefresh } from '@/services/fx';
import { ReminderHost } from '@/components/ReminderHost';
import { Onboarding } from '@/components/Onboarding';

export default function RootLayout() {
  const hydrated = useStore((s) => s.hydrated);
  const onboarded = useStore((s) => !!s.settings.onboarded);
  useFxRefresh(hydrated);
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {!hydrated ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}>
          <ActivityIndicator color={C.primary} />
        </View>
      ) : !onboarded ? (
        <Onboarding />
      ) : (
        <Stack
          screenOptions={{
            headerTintColor: C.primaryDark,
            headerTitleStyle: { color: C.text, fontWeight: '700' },
            headerStyle: { backgroundColor: '#fff' },
            contentStyle: { backgroundColor: C.bg },
            headerBackTitle: 'Назад',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Главная' }} />
          <Stack.Screen name="voice" options={{ title: 'Голосовая заметка', presentation: 'modal' }} />
          <Stack.Screen name="client/[id]" options={{ title: 'Клиент' }} />
          <Stack.Screen name="property/[id]" options={{ title: 'Объект' }} />
          <Stack.Screen name="property/edit" options={{ title: 'Объект', presentation: 'modal' }} />
          <Stack.Screen name="showing/new" options={{ title: 'Назначить показ', presentation: 'modal' }} />
          <Stack.Screen name="showing/[id]" options={{ title: 'Показ' }} />
          <Stack.Screen name="showings" options={{ title: 'Показы' }} />
          <Stack.Screen name="tasks" options={{ title: 'Задачи' }} />
          <Stack.Screen name="report" options={{ title: 'Отчёт по объявлениям' }} />
          <Stack.Screen name="listing/[id]" options={{ title: 'Публикация' }} />
          <Stack.Screen name="import" options={{ title: 'Импорт статистики', presentation: 'modal' }} />
          <Stack.Screen name="compare/[id]" options={{ title: 'Сравнение и оценка' }} />
          <Stack.Screen name="message" options={{ title: 'Сообщение', presentation: 'modal' }} />
          <Stack.Screen name="search" options={{ title: 'Поиск по базе' }} />
          <Stack.Screen name="developers" options={{ title: 'Застройщики и ЖК' }} />
          <Stack.Screen name="developer/[id]" options={{ title: 'Застройщик' }} />
          <Stack.Screen name="deal/[id]" options={{ title: 'Сделка' }} />
          <Stack.Screen name="document/[id]" options={{ title: 'Документ' }} />
          <Stack.Screen name="photos/[id]" options={{ title: 'Фото и обложка' }} />
          <Stack.Screen name="settings" options={{ title: 'Настройки' }} />
        </Stack>
      )}
      {hydrated && onboarded ? <ReminderHost /> : null}
      <ToastHost />
      <ConfirmHost />
    </SafeAreaProvider>
  );
}
