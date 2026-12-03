// Карточка клиента: контакты, несколько запросов одновременно, подходящие объекты,
// показы, задачи и история (включая голосовые заметки с исходной расшифровкой).
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { districtName, districtsOfCity } from '@/domain/geo';
import { clientTitle, completeTask, acceptSuggestion, dismissSuggestion, matchingRequests, normalizePhone, requestText } from '@/domain/ops';
import { formatDateRu, humanDateTime, localDate } from '@/domain/time';
import { uuid } from '@/domain/id';
import { whatsappUrl, telegramUrl } from '@/domain/messages';
import type { Client, ClientRequest, ClientRole, Currency, FxRate, PropertyType, RequestKind } from '@/domain/types';
import { useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, DemoBadge, Divider, Empty, Field, H2, Row, Screen, Segmented, T } from '@/ui/kit';
import { PropertyRow, ShowingLine, TaskRow } from '@/ui/rows';
import { call, confirmAsync, openUrl } from '@/ui/actions';
import { useNow } from '@/ui/hooks';
import { toast } from '@/ui/toast';

const ROLES: ClientRole[] = ['покупатель', 'продавец', 'арендатор', 'арендодатель', 'собственник', 'инвестор'];
const KIND_LABEL: Record<string, string> = { note: 'заметка', call: 'звонок', message: 'сообщение', showing: 'показ', feedback: 'отзыв', voice: 'голосовая заметка', system: 'система' };

export default function ClientCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow();
  const client = useStore((s) => s.clients.find((c) => c.id === id));
  const allRequests = useStore((s) => s.requests);
  const properties = useStore((s) => s.properties);
  const showingsAll = useStore((s) => s.showings);
  const tasksAll = useStore((s) => s.tasks);
  const interactionsAll = useStore((s) => s.interactions);
  const voiceNotes = useStore((s) => s.voiceNotes);
  const links = useStore((s) => s.links);
  const fx = useStore((s) => s.fx);
  const update = useStore((s) => s.update);
  const [editing, setEditing] = useState(false);
  const [addingRequest, setAddingRequest] = useState(false);
  const [openNote, setOpenNote] = useState<string | null>(null);

  const requests = allRequests.filter((r) => r.clientId === id);
  const showings = showingsAll.filter((x) => x.clientId === id).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  const tasks = tasksAll.filter((t) => t.clientId === id && (t.status === 'open' || t.status === 'suggested'));
  const history = useMemo(() => interactionsAll.filter((i) => i.clientId === id).sort((a, b) => b.at.localeCompare(a.at)), [interactionsAll, id]);
  const owned = properties.filter((p) => p.ownerClientId === id || links.some((l) => l.clientId === id && l.propertyId === p.id && l.relation === 'owner'));
  const rejected = new Set(links.filter((l) => l.clientId === id && l.relation === 'rejected').map((l) => l.propertyId));
  const shown = new Set(links.filter((l) => l.clientId === id && (l.relation === 'shown' || l.relation === 'offered')).map((l) => l.propertyId));

  if (!client) return <Empty text="Клиент не найден или удалён." />;

  const save = (patch: Partial<Client>) => update((s) => ({ ...s, clients: s.clients.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c)) }));
  const phone = client.whatsapp || client.phones[0];

  return (
    <Screen testID="client-card">
      <Stack.Screen options={{ title: clientTitle(client) }} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={6} style={{ flex: 1 }}>
            <T bold style={{ fontSize: 20 }}>{clientTitle(client)}</T>
            <DemoBadge show={client.isDemo} />
          </Row>
          <Btn small kind="ghost" title={editing ? 'Свернуть' : 'Изменить'} onPress={() => setEditing((v) => !v)} testID="client-edit" />
        </Row>
        {client.name
          ? client.phones.map((p) => (
              <T key={p} sub selectable>
                {p}
              </T>
            ))
          : null}
        {client.roles.length ? (
          <Row wrap gap={6}>
            {client.roles.map((r) => (
              <Chip key={r} label={r} />
            ))}
          </Row>
        ) : null}
        {client.nextStep ? <T style={{ color: C.primaryDark }}>→ Следующий шаг: {client.nextStep.text}</T> : null}
        {client.notes ? <T small sub>{client.notes}</T> : null}
        <Row wrap>
          {client.phones[0] ? <Btn small kind="secondary" icon="📞" title="Позвонить" onPress={() => call(client.phones[0])} /> : null}
          {phone ? <Btn small kind="secondary" icon="💬" title="WhatsApp" onPress={() => openUrl(whatsappUrl(phone, ''))} /> : null}
          {client.telegram ? <Btn small kind="secondary" icon="✈️" title="Telegram" onPress={() => openUrl(telegramUrl(client.telegram, ''))} /> : null}
        </Row>
      </Card>

      {editing ? (
        <EditClient
          client={client}
          onSave={(p) => {
            save(p);
            setEditing(false);
            toast('Сохранено');
          }}
        />
      ) : null}

      <Row wrap>
        <Btn icon="🎙" title="Заметка" onPress={() => router.push(`/voice?clientId=${id}`)} testID="client-voice" />
        <Btn kind="secondary" icon="📅" title="Показ" onPress={() => router.push(`/showing/new?clientId=${id}`)} testID="client-showing" />
        <Btn kind="secondary" icon="✉️" title="Сообщение" onPress={() => router.push(`/message?clientId=${id}`)} />
        <Btn kind="ghost" icon="📞" title="Запись звонка" onPress={() => router.push(`/voice?clientId=${id}&kind=call_recording`)} />
      </Row>

      <H2 right={<Btn small kind="ghost" title="＋ Запрос" onPress={() => setAddingRequest((v) => !v)} testID="add-request" />}>Запросы</H2>
      {addingRequest ? (
        <RequestForm
          onCancel={() => setAddingRequest(false)}
          onSave={(r) => {
            update((s) => ({ ...s, requests: [...s.requests, { ...r, id: uuid(), clientId: id!, status: 'active', updatedAt: new Date().toISOString() }] }));
            setAddingRequest(false);
            toast('Запрос добавлен');
          }}
        />
      ) : null}
      {requests.length ? null : <Empty text="Запросов пока нет. Клиент может одновременно продавать свою квартиру и покупать другую — добавьте оба." />}
      {requests.map((r) => (
        <RequestCard key={r.id} r={r} clientId={id!} fx={fx} rejected={rejected} shown={shown} />
      ))}

      {owned.length ? <H2>Объекты клиента</H2> : null}
      {owned.map((p) => (
        <PropertyRow key={p.id} p={p} />
      ))}

      {tasks.length ? <H2>Задачи</H2> : null}
      {tasks.map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          now={now}
          testID={`client-task-${t.id}`}
          onDone={() => update((s) => completeTask(s, t.id, new Date()))}
          onAccept={() => update((s) => acceptSuggestion(s, t.id))}
          onDismiss={() => update((s) => dismissSuggestion(s, t.id))}
        />
      ))}

      {showings.length ? <H2>Показы</H2> : null}
      {showings.map((sh) => (
        <ShowingLine key={sh.id} showing={sh} now={now} />
      ))}

      <H2>История</H2>
      {history.length ? (
        <Card testID="client-history">
          {history.map((i, idx) => {
            const note = i.sourceNoteId ? voiceNotes.find((v) => v.id === i.sourceNoteId) : undefined;
            const p = i.propertyId ? properties.find((x) => x.id === i.propertyId) : undefined;
            return (
              <View key={i.id} style={{ gap: 2 }}>
                {idx ? <Divider /> : null}
                <T small faint>
                  {humanDateTime(i.at, localDate(now))} · {KIND_LABEL[i.kind]}
                  {p ? ` · ${[districtName(p.districtId), p.rooms ? `${p.rooms}-комн.` : ''].filter(Boolean).join(' ')}` : ''}
                </T>
                <T style={i.kind === 'feedback' ? { color: i.sentiment === 'disliked' ? C.danger : i.sentiment === 'liked' ? C.primaryDark : C.warn } : undefined}>{i.text}</T>
                {note ? (
                  <Pressable onPress={() => setOpenNote(openNote === i.id ? null : i.id)}>
                    <T small style={{ color: C.info }}>{openNote === i.id ? 'Скрыть расшифровку' : '🎙 Исходная расшифровка'}</T>
                    {openNote === i.id ? (
                      <View style={{ backgroundColor: C.bg, padding: 8, borderRadius: 8 }}>
                        <T small selectable>
                          {note.transcript}
                        </T>
                        {note.summary ? <T small sub>{note.summary}</T> : null}
                      </View>
                    ) : null}
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </Card>
      ) : (
        <Empty text="История пуста." />
      )}
      <Btn
        kind="ghost"
        title="Удалить клиента"
        onPress={async () => {
          if (!(await confirmAsync('Удалить клиента?', 'Запросы, задачи и история клиента тоже будут удалены.'))) return;
          update((s) => ({
            ...s,
            clients: s.clients.filter((c) => c.id !== id),
            requests: s.requests.filter((r) => r.clientId !== id),
            interactions: s.interactions.filter((i) => i.clientId !== id),
            tasks: s.tasks.filter((t) => t.clientId !== id),
            showings: s.showings.filter((x) => x.clientId !== id),
            links: s.links.filter((l) => l.clientId !== id),
          }));
          router.back();
        }}
      />
    </Screen>
  );
}

function EditClient({ client, onSave }: { client: Client; onSave: (p: Partial<Client>) => void }) {
  const [name, setName] = useState(client.name);
  const [phones, setPhones] = useState(client.phones.join(', '));
  const [telegram, setTelegram] = useState(client.telegram ?? '');
  const [notes, setNotes] = useState(client.notes ?? '');
  const [roles, setRoles] = useState<ClientRole[]>(client.roles);
  const [gender, setGender] = useState<'f' | 'm' | undefined>(client.gender);
  return (
    <Card>
      <Field label="Имя" value={name} onChangeText={setName} testID="client-name" />
      <Field label="Телефоны (через запятую)" value={phones} onChangeText={setPhones} keyboardType="phone-pad" testID="client-phones" />
      <Field label="Telegram" value={telegram} onChangeText={setTelegram} placeholder="@username" autoCapitalize="none" />
      <T small sub>Обращение в сообщениях</T>
      <Segmented
        value={gender ?? 'm'}
        onChange={(v) => setGender(v)}
        options={[
          { value: 'f', label: 'Женщина' },
          { value: 'm', label: 'Мужчина' },
        ]}
      />
      <T small sub>Роли</T>
      <Row wrap gap={6}>
        {ROLES.map((r) => (
          <Chip key={r} label={r} active={roles.includes(r)} onPress={() => setRoles(roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r])} />
        ))}
      </Row>
      <Field label="Заметки" value={notes} onChangeText={setNotes} multiline />
      <Btn
        title="Сохранить"
        testID="client-save"
        onPress={() =>
          onSave({
            name: name.trim(),
            phones: phones
              .split(',')
              .map((p) => p.trim())
              .filter(Boolean)
              .map(normalizePhone),
            telegram: telegram.trim() || undefined,
            notes: notes.trim() || undefined,
            roles,
            gender,
          })
        }
      />
    </Card>
  );
}

function RequestCard({ r, clientId, fx, rejected, shown }: { r: ClientRequest; clientId: string; fx: FxRate; rejected: Set<string>; shown: Set<string> }) {
  const properties = useStore((s) => s.properties);
  const update = useStore((s) => s.update);
  const [edit, setEdit] = useState(false);
  const matches = r.status === 'active' && (r.kind === 'buy' || r.kind === 'rent') ? properties.filter((p) => p.status === 'в работе' && !rejected.has(p.id) && matchingRequests(p, [r], { fx }).length) : [];
  const own = r.propertyId ? properties.find((p) => p.id === r.propertyId) : undefined;
  if (edit) {
    return (
      <RequestForm
        initial={r}
        onCancel={() => setEdit(false)}
        onSave={(patch) => {
          update((s) => ({ ...s, requests: s.requests.map((x) => (x.id === r.id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x)) }));
          setEdit(false);
        }}
      />
    );
  }
  return (
    <Card testID={`request-${r.kind}`} style={r.status !== 'active' ? { opacity: 0.6 } : undefined}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold style={{ flex: 1 }}>
          {requestText(r)}
        </T>
        <Chip label={r.status === 'active' ? 'активен' : r.status === 'paused' ? 'на паузе' : 'закрыт'} tone={r.status === 'active' ? 'primary' : undefined} />
      </Row>
      {r.notes ? <T small sub>{r.notes}</T> : null}
      {own ? <T small>Объект клиента: {own.address || own.landmark || districtName(own.districtId)}</T> : null}
      <T small faint>Обновлён {formatDateRu(localDate(r.updatedAt))}</T>
      {matches.length ? (
        <View style={{ gap: 6 }}>
          <T small bold>Подходят из базы: {matches.length}</T>
          {matches.slice(0, 4).map((p) => (
            <PropertyRow
              key={p.id}
              p={p}
              right={shown.has(p.id) ? <Chip label="предлагали" tone="info" /> : <Btn small kind="secondary" title="Показ" onPress={() => router.push(`/showing/new?clientId=${clientId}&propertyId=${p.id}`)} />}
            />
          ))}
        </View>
      ) : r.status === 'active' && (r.kind === 'buy' || r.kind === 'rent') ? (
        <T small faint>Подходящих объектов в базе пока нет.</T>
      ) : null}
      <Row wrap>
        <Btn small kind="ghost" title="Изменить" onPress={() => setEdit(true)} />
        <Btn
          small
          kind="ghost"
          title={r.status === 'active' ? 'Пауза' : 'Возобновить'}
          onPress={() => update((s) => ({ ...s, requests: s.requests.map((x) => (x.id === r.id ? { ...x, status: x.status === 'active' ? 'paused' : 'active' } : x)) }))}
        />
        {r.status !== 'closed' ? <Btn small kind="ghost" title="Закрыть" onPress={() => update((s) => ({ ...s, requests: s.requests.map((x) => (x.id === r.id ? { ...x, status: 'closed' } : x)) }))} /> : null}
      </Row>
    </Card>
  );
}

type RequestDraft = Pick<ClientRequest, 'kind' | 'propertyTypes' | 'rooms' | 'budgetMin' | 'budgetMax' | 'currency' | 'districtIds' | 'notes'>;

function RequestForm({ initial, onSave, onCancel }: { initial?: ClientRequest; onSave: (r: RequestDraft) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<RequestKind>(initial?.kind ?? 'buy');
  const [rooms, setRooms] = useState<number[]>(initial?.rooms ?? []);
  const [type, setType] = useState<PropertyType>(initial?.propertyTypes[0] ?? 'квартира');
  const [min, setMin] = useState(initial?.budgetMin ? String(initial.budgetMin) : '');
  const [max, setMax] = useState(initial?.budgetMax ? String(initial.budgetMax) : '');
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? 'USD');
  const [districts, setDistricts] = useState<string[]>(initial?.districtIds ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const all = districtsOfCity('bishkek').filter((d) => d.kind !== 'район');
  return (
    <Card testID="request-form">
      <Segmented
        value={kind}
        onChange={(v) => {
          setKind(v);
          if (v === 'rent' || v === 'rent_out') setCurrency('KGS');
        }}
        options={[
          { value: 'buy', label: 'Купить' },
          { value: 'sell', label: 'Продать' },
          { value: 'rent', label: 'Снять' },
          { value: 'rent_out', label: 'Сдать' },
        ]}
      />
      <Row wrap gap={6}>
        {(['квартира', 'дом', 'участок', 'коммерция'] as PropertyType[]).map((t) => (
          <Chip key={t} label={t} active={type === t} onPress={() => setType(t)} />
        ))}
      </Row>
      <T small sub>Комнаты</T>
      <Row wrap gap={6}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Chip key={n} label={String(n)} active={rooms.includes(n)} onPress={() => setRooms(rooms.includes(n) ? rooms.filter((x) => x !== n) : [...rooms, n].sort())} />
        ))}
      </Row>
      <Row gap={6}>
        <View style={{ flex: 1 }}>
          <Field label="Бюджет от" keyboardType="numeric" value={min} onChangeText={setMin} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="до" keyboardType="numeric" value={max} onChangeText={setMax} testID="request-max" />
        </View>
      </Row>
      <Row gap={6}>
        <Chip label="$ USD" active={currency === 'USD'} onPress={() => setCurrency('USD')} />
        <Chip label="сом" active={currency === 'KGS'} onPress={() => setCurrency('KGS')} />
      </Row>
      <T small sub>Районы</T>
      <Row wrap gap={6}>
        {all.map((d) => (
          <Chip key={d.id} label={d.name} active={districts.includes(d.id)} onPress={() => setDistricts(districts.includes(d.id) ? districts.filter((x) => x !== d.id) : [...districts, d.id])} />
        ))}
      </Row>
      <Field label="Заметка к запросу" value={notes} onChangeText={setNotes} />
      <Row>
        <Btn
          title="Сохранить запрос"
          testID="request-save"
          onPress={() =>
            onSave({
              kind,
              propertyTypes: [type],
              rooms,
              budgetMin: Number(min.replace(/\D/g, '')) || undefined,
              budgetMax: Number(max.replace(/\D/g, '')) || undefined,
              currency,
              districtIds: districts,
              notes: notes.trim() || undefined,
            })
          }
        />
        <Btn kind="ghost" title="Отмена" onPress={onCancel} />
      </Row>
      {kind === 'sell' || kind === 'rent_out' ? <Banner text="Объект клиента добавьте в разделе «Объекты» и укажите клиента собственником." /> : null}
    </Card>
  );
}
