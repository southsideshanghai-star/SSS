// Черновики сообщений и объявлений. Тон — обычный разговорный, без канцелярита и давления.
// Объявление собирается только из заполненных полей карточки; отправку подтверждает агент.
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { CHANNEL_TITLE, afterShowingMessage, containsBanned, listingDraft, telegramUrl, thinkingFollowUp, whatsappUrl, type Channel } from '@/domain/messages';
import { propertyLabel } from '@/domain/nlp/parse';
import { clientTitle } from '@/domain/ops';
import { uuid } from '@/domain/id';
import { getData, useStore } from '@/store/store';
import { Banner, Btn, Card, Chip, Empty, Field, H2, Row, Screen, Segmented, T } from '@/ui/kit';
import { copy, openUrl } from '@/ui/actions';
import { PropertyRow } from '@/ui/rows';
import { toast } from '@/ui/toast';

const LISTING_CHANNELS: Channel[] = ['house_kg', 'lalafo', 'instagram', 'whatsapp', 'telegram'];

export default function MessageScreen() {
  const params = useLocalSearchParams<{ clientId?: string; propertyId?: string }>();
  const client = useStore((s) => s.clients.find((c) => c.id === params.clientId));
  const property = useStore((s) => s.properties.find((p) => p.id === params.propertyId));
  if (property && !client) return <ListingTexts propertyId={property.id} />;
  if (client) return <ClientMessage clientId={client.id} propertyId={property?.id} />;
  return <Empty text="Откройте сообщение из карточки клиента или объекта." />;
}

function ListingTexts({ propertyId }: { propertyId: string }) {
  const p = useStore((s) => s.properties.find((x) => x.id === propertyId))!;
  const settings = useStore((s) => s.settings);
  const complexes = useStore((s) => s.complexes);
  const update = useStore((s) => s.update);
  const [channel, setChannel] = useState<Channel>('house_kg');
  const complexName = complexes.find((c) => c.id === p.complexId)?.name;
  const generated = useMemo(() => listingDraft(p, channel, settings, complexName), [p, channel, settings, complexName]);
  const [edited, setEdited] = useState<Partial<Record<Channel, string>>>({});
  const text = edited[channel] ?? generated;
  const banned = containsBanned(text);
  return (
    <Screen testID="listing-texts">
      <T sub>{propertyLabel(p)}</T>
      <Row wrap gap={6}>
        {LISTING_CHANNELS.map((c) => (
          <Chip key={c} label={CHANNEL_TITLE[c]} active={channel === c} onPress={() => setChannel(c)} testID={`channel-${c}`} />
        ))}
      </Row>
      <Field testID="listing-text" value={text} onChangeText={(t) => setEdited({ ...edited, [channel]: t })} multiline style={{ minHeight: 220 }} />
      {banned.length ? <Banner tone="warn" text={`Есть рекламные клише: ${banned.join(', ')}. Лучше заменить конкретикой из карточки.`} /> : null}
      <Row wrap>
        <Btn icon="📋" title="Копировать" onPress={() => copy(text, 'Текст')} testID="copy-listing" />
        {channel === 'whatsapp' ? <Btn kind="secondary" title="Открыть WhatsApp" onPress={() => openUrl(whatsappUrl(undefined, text))} /> : null}
        {channel === 'telegram' ? <Btn kind="secondary" title="Открыть Telegram" onPress={() => openUrl(telegramUrl(undefined, text))} /> : null}
        {edited[channel] ? <Btn kind="ghost" title="Вернуть исходный" onPress={() => setEdited({ ...edited, [channel]: undefined })} /> : null}
      </Row>
      <Btn
        kind="ghost"
        title="Сохранить черновик"
        onPress={() => {
          update((s) => ({ ...s, drafts: [{ id: uuid(), channel, text, propertyId, createdAt: new Date().toISOString() }, ...s.drafts] }));
          toast('Черновик сохранён');
        }}
      />
      <Banner text="Текст собран только из заполненных полей карточки. Ремонт, вид из окна, документы, торг и согласие собственника не добавляются, пока их нет в карточке. Публикуете вы сами." />
      {p.photos.length ? null : <T small faint>Фото к объекту ещё не добавлены — объявления с фото получают больше обращений.</T>}
    </Screen>
  );
}

function ClientMessage({ clientId, propertyId }: { clientId: string; propertyId?: string }) {
  const client = useStore((s) => s.clients.find((c) => c.id === clientId))!;
  const properties = useStore((s) => s.properties);
  const showings = useStore((s) => s.showings);
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.update);
  const lastShowing = showings.filter((x) => x.clientId === clientId && x.status === 'done').sort((a, b) => b.startsAt.localeCompare(a.startsAt))[0];
  const [kind, setKind] = useState<'after' | 'thinking'>(lastShowing?.outcome === 'thinking' ? 'thinking' : 'after');
  const after = useMemo(() => afterShowingMessage(getData(), client, new Date()), [client]);
  const generated = kind === 'after' ? after.text : thinkingFollowUp(client, properties.find((p) => p.id === (propertyId ?? lastShowing?.propertyId)), settings);
  const [text, setText] = useState<string | null>(null);
  const value = text ?? generated;
  const phone = client.whatsapp || client.phones[0];
  const markSent = (channel: 'whatsapp' | 'telegram') => {
    const now = new Date().toISOString();
    update((s) => ({
      ...s,
      drafts: [{ id: uuid(), channel, text: value, clientId, createdAt: now, sentAt: now }, ...s.drafts],
      interactions: [...s.interactions, { id: uuid(), kind: 'message', text: `Отправлено сообщение: «${value.slice(0, 120)}${value.length > 120 ? '…' : ''}»`, clientId, at: now }],
      links: [...s.links, ...after.optionIds.filter((pid) => !s.links.some((l) => l.clientId === clientId && l.propertyId === pid)).slice(0, 2).map((pid) => ({ id: uuid(), clientId, propertyId: pid, relation: 'offered' as const, createdAt: now }))],
    }));
    toast('Отмечено как отправленное');
    router.back();
  };
  return (
    <Screen testID="client-message">
      <T sub>Сообщение для: {clientTitle(client)}</T>
      <Segmented
        value={kind}
        onChange={(v) => {
          setKind(v);
          setText(null);
        }}
        options={[
          { value: 'after', label: 'После показа' },
          { value: 'thinking', label: 'Клиент думает' },
        ]}
      />
      <Field testID="client-message-text" value={value} onChangeText={setText} multiline style={{ minHeight: 140 }} />
      {containsBanned(value).length ? <Banner tone="warn" text="Есть рекламные клише — лучше переписать проще." /> : null}
      <Row wrap>
        <Btn icon="💬" title="WhatsApp" onPress={() => openUrl(whatsappUrl(phone, value))} />
        {client.telegram ? <Btn kind="secondary" icon="✈️" title="Telegram" onPress={() => openUrl(telegramUrl(client.telegram, value))} /> : null}
        <Btn kind="secondary" icon="📋" title="Копировать" onPress={() => copy(value, 'Текст')} />
      </Row>
      <T small faint>Сообщение не уходит автоматически. После отправки отметьте:</T>
      <Row wrap>
        <Btn small kind="ghost" title="Отправил(а) в WhatsApp" onPress={() => markSent('whatsapp')} />
        {client.telegram ? <Btn small kind="ghost" title="Отправил(а) в Telegram" onPress={() => markSent('telegram')} /> : null}
      </Row>
      {kind === 'after' && after.optionIds.length ? (
        <>
          <H2>Варианты, о которых речь</H2>
          {after.optionIds.slice(0, 3).map((id) => {
            const p = properties.find((x) => x.id === id);
            return p ? <PropertyRow key={id} p={p} /> : null;
          })}
        </>
      ) : null}
      <Card>
        <T small sub>Тон: на «вы», по имени, коротко. Без «уникальных предложений», давления и сроков «только сегодня».</T>
      </Card>
    </Screen>
  );
}
