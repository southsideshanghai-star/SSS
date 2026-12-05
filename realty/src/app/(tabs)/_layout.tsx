import { Tabs } from 'expo-router/js-tabs';
import { router, usePathname } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '@/ui/kit';

function Icon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>;
}

/** Кнопка голосовой заметки — в разделах; у ассистента свой микрофон в строке ввода. */
function MicButton() {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  if (path === '/') return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right: 16, bottom: 64 + insets.bottom, zIndex: 50 }}>
      <Pressable
        testID="mic-fab"
        accessibilityRole="button"
        accessibilityLabel="Голосовая заметка"
        onPress={() => router.push('/voice')}
        style={({ pressed }) => ({
          width: 62,
          height: 62,
          borderRadius: 31,
          backgroundColor: pressed ? C.primaryDark : C.primary,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOpacity: 0.25,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: 6,
        })}
      >
        <Text style={{ fontSize: 28 }}>🎙</Text>
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: C.primary,
          tabBarInactiveTintColor: C.sub,
          tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
          headerTitleStyle: { fontWeight: '800', color: C.text },
          headerStyle: { backgroundColor: '#fff' },
          sceneStyle: { backgroundColor: C.bg },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Ассистент', headerShown: false, tabBarIcon: ({ focused }) => <Icon glyph="💬" focused={focused} /> }} />
        <Tabs.Screen name="today" options={{ title: 'Сегодня', tabBarIcon: ({ focused }) => <Icon glyph="☀️" focused={focused} /> }} />
        <Tabs.Screen name="clients" options={{ title: 'Клиенты', tabBarIcon: ({ focused }) => <Icon glyph="👥" focused={focused} /> }} />
        <Tabs.Screen name="map" options={{ title: 'Карта', headerShown: false, tabBarIcon: ({ focused }) => <Icon glyph="🗺️" focused={focused} /> }} />
        <Tabs.Screen name="objects" options={{ title: 'Объекты', tabBarIcon: ({ focused }) => <Icon glyph="🏠" focused={focused} /> }} />
      </Tabs>
      <MicButton />
    </View>
  );
}
