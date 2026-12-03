// Небольшой набор компонентов интерфейса. Крупные зоны нажатия, контрастный текст —
// приложением пользуются на ходу и на улице.
import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const C = {
  bg: '#f4f6f5',
  card: '#ffffff',
  text: '#14231f',
  sub: '#5b6b66',
  faint: '#8a9893',
  line: '#e2e8e5',
  primary: '#0e7c66',
  primaryDark: '#0a5c4c',
  primarySoft: '#e3f3ee',
  warn: '#b45309',
  warnSoft: '#fff4e0',
  danger: '#c0392b',
  dangerSoft: '#fdecea',
  info: '#2563eb',
  infoSoft: '#e8efff',
  violet: '#7c3aed',
  violetSoft: '#f1eafe',
  demo: '#9a6b00',
};

export function Screen({ children, scroll = true, padded = true, bottomInset = 24, testID }: { children: ReactNode; scroll?: boolean; padded?: boolean; bottomInset?: number; testID?: string }) {
  const insets = useSafeAreaInsets();
  const style: ViewStyle = { padding: padded ? 16 : 0, paddingBottom: (padded ? 16 : 0) + bottomInset + insets.bottom, gap: 12 };
  if (!scroll) return <View testID={testID} style={[{ flex: 1, backgroundColor: C.bg }, style]}>{children}</View>;
  return (
    <ScrollView testID={testID} style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={style} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, onPress, testID, tone }: { children: ReactNode; style?: ViewStyle; onPress?: () => void; testID?: string; tone?: 'warn' | 'danger' | 'info' | 'primary' | 'violet' }) {
  const toneStyle = tone ? { borderLeftWidth: 4, borderLeftColor: tone === 'warn' ? C.warn : tone === 'danger' ? C.danger : tone === 'info' ? C.info : tone === 'violet' ? C.violet : C.primary } : null;
  if (onPress) {
    return (
      <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [s.card, toneStyle, style, pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  }
  return <View testID={testID} style={[s.card, toneStyle, style]}>{children}</View>;
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={s.h1}>{children}</Text>;
}

export function H2({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={s.h2row}>
      <Text style={s.h2}>{children}</Text>
      {right}
    </View>
  );
}

export function T({ children, style, sub, faint, bold, small, numberOfLines, selectable, testID }: { children: ReactNode; style?: TextStyle | TextStyle[]; sub?: boolean; faint?: boolean; bold?: boolean; small?: boolean; numberOfLines?: number; selectable?: boolean; testID?: string }) {
  return (
    <Text
      testID={testID}
      selectable={selectable}
      numberOfLines={numberOfLines}
      style={[{ color: sub ? C.sub : faint ? C.faint : C.text, fontSize: small ? 13 : 15, lineHeight: small ? 18 : 21 }, bold && { fontWeight: '700' }, style as TextStyle]}
    >
      {children}
    </Text>
  );
}

export function Row({ children, style, gap = 8, wrap }: { children: ReactNode; style?: ViewStyle; gap?: number; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Btn({
  title,
  onPress,
  kind = 'primary',
  icon,
  small,
  disabled,
  loading,
  testID,
  style,
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'warn';
  icon?: string;
  small?: boolean;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  style?: ViewStyle;
}) {
  const bg = kind === 'primary' ? C.primary : kind === 'danger' ? C.danger : kind === 'warn' ? C.warn : kind === 'secondary' ? C.primarySoft : 'transparent';
  const fg = kind === 'primary' || kind === 'danger' || kind === 'warn' ? '#fff' : C.primaryDark;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: bg, paddingVertical: small ? 7 : 12, paddingHorizontal: small ? 10 : 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
        kind === 'ghost' && { borderWidth: 1, borderColor: C.line },
        (disabled || loading) && { opacity: 0.5 },
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Text style={{ fontSize: small ? 14 : 16 }}>{icon}</Text> : null}
      <Text style={{ color: fg, fontWeight: '700', fontSize: small ? 13 : 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress, tone, testID, icon }: { label: string; active?: boolean; onPress?: () => void; tone?: 'warn' | 'danger' | 'info' | 'violet' | 'demo' | 'primary'; testID?: string; icon?: string }) {
  const colors: Record<string, [string, string]> = {
    warn: [C.warnSoft, C.warn],
    danger: [C.dangerSoft, C.danger],
    info: [C.infoSoft, C.info],
    violet: [C.violetSoft, C.violet],
    demo: ['#fff6d6', C.demo],
    primary: [C.primarySoft, C.primaryDark],
  };
  const [bg, fg] = active ? [C.primary, '#fff'] : tone ? colors[tone] : ['#eef2f0', C.text];
  const content = (
    <Text style={{ color: fg, fontSize: 13, fontWeight: '600' }}>
      {icon ? `${icon} ` : ''}
      {label}
    </Text>
  );
  if (!onPress) return <View testID={testID} style={[s.chip, { backgroundColor: bg }]}>{content}</View>;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.chip, { backgroundColor: bg }, pressed && { opacity: 0.8 }]}>
      {content}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label?: string; hint?: string }) {
  return (
    <View style={{ gap: 4 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={C.faint} {...props} style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }, props.style]} />
      {hint ? <Text style={{ color: C.faint, fontSize: 12 }}>{hint}</Text> : null}
    </View>
  );
}

export function Segmented<V extends string>({ value, options, onChange, testID }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; testID?: string }) {
  return (
    <View testID={testID} style={s.seg}>
      {options.map((o) => (
        <Pressable key={o.value} accessibilityRole="button" accessibilityLabel={o.label} onPress={() => onChange(o.value)} style={[s.segItem, value === o.value && s.segActive]}>
          <Text style={{ color: value === o.value ? '#fff' : C.text, fontWeight: '600', fontSize: 13 }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function KV({ k, v, testID }: { k: string; v?: ReactNode; testID?: string }) {
  if (v === undefined || v === null || v === '') return null;
  return (
    <View testID={testID} style={{ flexDirection: 'row', paddingVertical: 4, gap: 8 }}>
      <Text style={{ color: C.sub, width: 130, fontSize: 14 }}>{k}</Text>
      <Text style={{ color: C.text, flex: 1, fontSize: 14 }} selectable>
        {v}
      </Text>
    </View>
  );
}

export function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', padding: 20, gap: 10 }}>
      <Text style={{ color: C.sub, textAlign: 'center' }}>{text}</Text>
      {action}
    </View>
  );
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: C.line, marginVertical: 6 }} />;
}

export function DemoBadge({ show }: { show?: boolean }) {
  if (!show) return null;
  return <Chip label="демо" tone="demo" />;
}

export function Banner({ text, tone = 'info', action }: { text: string; tone?: 'info' | 'warn' | 'danger'; action?: ReactNode }) {
  const [bg, fg] = tone === 'warn' ? [C.warnSoft, C.warn] : tone === 'danger' ? [C.dangerSoft, C.danger] : [C.infoSoft, C.info];
  return (
    <View style={{ backgroundColor: bg, padding: 12, borderRadius: 12, gap: 8 }}>
      <Text style={{ color: fg, fontSize: 13, lineHeight: 18 }}>{text}</Text>
      {action}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, padding: 14, gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  h1: { fontSize: 24, fontWeight: '800', color: C.text },
  h2row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  h2: { fontSize: 17, fontWeight: '800', color: C.text },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  label: { color: C.sub, fontSize: 13, fontWeight: '600' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: C.text },
  seg: { flexDirection: 'row', backgroundColor: '#e7ece9', borderRadius: 12, padding: 3, gap: 3 },
  segItem: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  segActive: { backgroundColor: C.primary },
});
