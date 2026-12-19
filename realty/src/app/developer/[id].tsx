// Застройщик: контакты, заметки с источником, ЖК (заявленный и фактический этап),
// документы ЖК, объекты в базе.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { districtName, districtsOfCity } from '@/domain/geo';
import { uuid } from '@/domain/id';
import { localDate } from '@/domain/time';
import type { Fact, Provenance } from '@/domain/types';
import { useStore } from '@/store/store';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Card, Chip, Empty, Field, H2, KV, Row, Screen, T } from '@/ui/kit';
import { PropertyRow } from '@/ui/rows';
import { call } from '@/ui/actions';
import { toast } from '@/ui/toast';
import { FactLine, PROVENANCE } from '@/ui/provenance';

export default function DeveloperScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useStore((s) => s.developers.find((x) => x.id === id));
  const complexes = useStore(useShallow((s) => s.complexes.filter((c) => c.developerId === id)));
  const properties = useStore((s) => s.properties);
  const update = useStore((s) => s.update);
  const [note, setNote] = useState('');
  const [source, setSource] = useState<Provenance>('agent_note');
  const [cxName, setCxName] = useState('');
  const [cxDistrict, setCxDistrict] = useState<string>();
  if (!d) return <Empty text="Застройщик не найден." />;
  const addNote = () => {
    const f: Fact = { value: note.trim(), source, updatedAt: localDate() };
    update((s) => ({ ...s, developers: s.developers.map((x) => (x.id === id ? { ...x, notes: [f, ...x.notes] } : x)) }));
    setNote('');
    toast('Заметка добавлена');
  };
  const setActual = (cid: string, value: string) => {
    update((s) => ({ ...s, complexes: s.complexes.map((c) => (c.id === cid ? { ...c, actualStage: { value, source: 'agent_note', updatedAt: localDate() } } : c)) }));
  };
  return (
    <Screen testID="developer-screen">
      <Stack.Screen options={{ title: d.name }} />
      <Card>
        <T bold style={{ fontSize: 18 }}>{d.name}</T>
        <KV k="Адрес" v={d.address} />
        <KV k="Сайт" v={d.website} />
        {d.phones.map((p) => (
          <Row key={p}>
            <T style={{ flex: 1 }}>{p}</T>
            <Btn small kind="secondary" title="Позвонить" onPress={() => call(p)} />
          </Row>
        ))}
      </Card>

      <H2>Заметки и факты</H2>
      {d.notes.map((f, i) => (
        <Card key={i}>
          <FactLine title="Факт" f={f} />
        </Card>
      ))}
      <Card>
        <Field value={note} onChangeText={setNote} placeholder="Что известно (сроки, качество, условия)" multiline />
        <Row wrap gap={6}>
          {(Object.keys(PROVENANCE) as Provenance[]).map((p) => (
            <Chip key={p} label={PROVENANCE[p].label} active={source === p} onPress={() => setSource(p)} />
          ))}
        </Row>
        <T small faint>«Проверено» — только если вы видели документ или объект сами.</T>
        <Btn small title="Добавить" onPress={addNote} disabled={!note.trim()} />
      </Card>

      <H2>Жилые комплексы</H2>
      {complexes.map((c) => {
        const props = properties.filter((p) => p.complexId === c.id);
        return (
          <Card key={c.id}>
            <T bold>ЖК «{c.name}»</T>
            <T small sub>{[districtName(c.districtId), c.address].filter(Boolean).join(', ')}</T>
            <FactLine title="Заявленный этап" f={c.declaredStage} />
            <FactLine title="Фактически" f={c.actualStage} />
            <FactLine title="Срок сдачи (заявлен)" f={c.declaredCompletion} />
            {c.documents.map((doc) => (
              <Row key={doc.title} wrap gap={6}>
                <T small style={{ flex: 1 }}>📄 {doc.title}</T>
                <Chip label={PROVENANCE[doc.source].label} tone={PROVENANCE[doc.source].tone} />
              </Row>
            ))}
            <StageEditor onSave={(v) => setActual(c.id, v)} />
            {props.length ? <T small bold>Объекты в базе: {props.length}</T> : null}
            {props.map((p) => (
              <PropertyRow key={p.id} p={p} />
            ))}
          </Card>
        );
      })}
      <Card>
        <T bold>Добавить ЖК</T>
        <Field value={cxName} onChangeText={setCxName} placeholder="Название ЖК" />
        <Row wrap gap={6}>
          {districtsOfCity('bishkek')
            .filter((x) => x.kind !== 'район')
            .slice(0, 14)
            .map((x) => (
              <Chip key={x.id} label={x.name} active={cxDistrict === x.id} onPress={() => setCxDistrict(x.id)} />
            ))}
        </Row>
        <Btn
          small
          title="Добавить ЖК"
          disabled={!cxName.trim()}
          onPress={() => {
            update((s) => ({ ...s, complexes: [...s.complexes, { id: uuid(), developerId: id!, name: cxName.trim(), cityId: 'bishkek', districtId: cxDistrict, documents: [] }] }));
            setCxName('');
          }}
        />
      </Card>
      <Btn kind="ghost" title="К списку застройщиков" onPress={() => router.back()} />
    </Screen>
  );
}

function StageEditor({ onSave }: { onSave: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState('');
  if (!open) return <Btn small kind="ghost" title="Отметить фактический этап" onPress={() => setOpen(true)} />;
  return (
    <Row>
      <Field value={v} onChangeText={setV} placeholder="что видно на объекте" style={{ flex: 1 }} />
      <Btn
        small
        title="ОК"
        onPress={() => {
          if (v.trim()) onSave(v.trim());
          setOpen(false);
          setV('');
        }}
      />
    </Row>
  );
}
