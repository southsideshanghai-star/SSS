// Сделка: чек-лист документов по статусам, даты, кто проверил, напоминания
// переполучить или перепроверить к дате сделки. Финальную отметку ставит человек.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DOC_STATUS_TITLE, docProgress, docTiming } from '@/domain/deals';
import { uuid } from '@/domain/id';
import { formatMoney } from '@/domain/money';
import { propertyLabel } from '@/domain/nlp/parse';
import { clientTitle } from '@/domain/ops';
import { addDays, formatDateRu, humanDay, localDate } from '@/domain/time';
import type { Deal, DealDocument } from '@/domain/types';
import { useStore } from '@/store/store';
import { useShallow } from 'zustand/react/shallow';
import { Banner, Btn, C, Card, Chip, Empty, Field, H2, KV, Row, Screen, T } from '@/ui/kit';
import { toast } from '@/ui/toast';

const ORDER: DealDocument['status'][] = ['needs_check', 'need_request', 'received', 'verified'];
const STAGES: Deal['stage'][] = ['подготовка', 'задаток', 'сделка назначена', 'закрыта', 'сорвалась'];

export default function DealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const deal = useStore((s) => s.deals.find((d) => d.id === id));
  const docs = useStore(useShallow((s) => s.documents.filter((d) => d.dealId === id)));
  const property = useStore((s) => s.properties.find((p) => p.id === deal?.propertyId));
  const clients = useStore((s) => s.clients);
  const tasks = useStore((s) => s.tasks);
  const update = useStore((s) => s.update);
  const [newDoc, setNewDoc] = useState('');
  const [dateInput, setDateInput] = useState(deal?.dealDate ?? '');
  if (!deal) return <Empty text="Сделка не найдена." />;
  const today = localDate();
  const buyer = clients.find((c) => c.id === deal.buyerClientId);
  const seller = clients.find((c) => c.id === deal.sellerClientId);
  const prog = docProgress(docs);
  const setDeal = (patch: Partial<Deal>) => update((s) => ({ ...s, deals: s.deals.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));

  const remind = (doc: DealDocument, title: string, date: string) => {
    if (tasks.some((t) => t.status === 'open' && t.title === title)) return toast('Такое напоминание уже есть');
    update((s) => ({ ...s, tasks: [...s.tasks, { id: uuid(), title, kind: 'document', due: { kind: 'date', date }, status: 'open', origin: 'manual', propertyId: deal.propertyId, dealId: deal.id, createdAt: new Date().toISOString() }] }));
    toast(`Напоминание на ${formatDateRu(date)}`);
  };

  return (
    <Screen testID="deal-screen">
      <Card>
        <T bold style={{ fontSize: 17 }}>{property ? propertyLabel(property) : 'Объект'}</T>
        <KV k="Покупатель" v={buyer ? clientTitle(buyer) : undefined} />
        <KV k="Продавец" v={seller ? clientTitle(seller) : undefined} />
        <KV k="Сумма" v={deal.amount ? formatMoney(deal.amount, deal.currency) : undefined} />
        <KV k="Дата сделки" v={deal.dealDate ? `${formatDateRu(deal.dealDate)} (${humanDay(deal.dealDate, today)})` : 'не назначена'} />
        <Row wrap gap={6}>
          {STAGES.map((s) => (
            <Chip key={s} label={s} active={deal.stage === s} onPress={() => setDeal({ stage: s })} />
          ))}
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={dateInput} onChangeText={setDateInput} placeholder="Дата сделки ГГГГ-ММ-ДД" />
          </View>
          <Btn small kind="secondary" title="Сохранить дату" onPress={() => (/^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? setDeal({ dealDate: dateInput }) : toast('Формат ГГГГ-ММ-ДД'))} />
        </Row>
        {property ? <Btn small kind="ghost" title="Карточка объекта" onPress={() => router.push(`/property/${property.id}`)} /> : null}
      </Card>

      <Card tone={prog.needAction ? 'warn' : 'primary'}>
        <T bold>Документы: проверено {prog.verified} из {prog.total}</T>
        {prog.needAction ? <T small>Требуют действия: {prog.needAction}</T> : null}
      </Card>
      <Banner text="Это рабочий чек-лист агента. Обязательность документа и срок его действия указываются, только если к документу добавлено актуальное официальное основание. Отметку «Проверено агентом» ставит человек." />

      {ORDER.map((st) => {
        const list = docs.filter((d) => d.status === st);
        if (!list.length) return null;
        return (
          <View key={st} style={{ gap: 8 }}>
            <H2>{DOC_STATUS_TITLE[st]} ({list.length})</H2>
            {list.map((d) => {
              const t = docTiming(d, deal, today);
              return (
                <Card key={d.id} tone={st === 'needs_check' ? 'warn' : st === 'verified' ? 'primary' : undefined} onPress={() => router.push(`/document/${d.id}`)} testID={`doc-${d.id}`}>
                  <T bold>{d.title}</T>
                  <T small sub>
                    {[d.issuedAt ? `выдан ${formatDateRu(d.issuedAt)}` : '', d.receivedAt ? `получен ${formatDateRu(d.receivedAt)}` : '', d.verifiedBy ? `проверил(а): ${d.verifiedBy}` : '', d.fileUri ? 'файл есть' : ''].filter(Boolean).join(' · ') || 'данных пока нет'}
                  </T>
                  {d.extracted?.length ? <T small style={{ color: C.info }}>Распознано полей: {d.extracted.length}</T> : null}
                  {t.warning ? <T small style={{ color: C.danger }}>{t.warning}</T> : null}
                  {d.legalBasis ? <T small faint>{t.note}</T> : null}
                  {t.recheckBy && st !== 'verified' ? (
                    <Btn small kind="ghost" title={`Напомнить перепроверить ${formatDateRu(t.recheckBy)}`} onPress={() => remind(d, `Перепроверить «${d.title}» перед сделкой`, t.recheckBy!)} />
                  ) : null}
                  {st === 'need_request' ? <Btn small kind="ghost" title="Напомнить запросить завтра" onPress={() => remind(d, `Запросить «${d.title}»`, addDays(today, 1))} /> : null}
                </Card>
              );
            })}
          </View>
        );
      })}

      <Card>
        <Field value={newDoc} onChangeText={setNewDoc} placeholder="Добавить документ в чек-лист" />
        <Btn
          small
          title="Добавить"
          disabled={!newDoc.trim()}
          onPress={() => {
            update((s) => ({ ...s, documents: [...s.documents, { id: uuid(), dealId: id!, title: newDoc.trim(), status: 'need_request' }] }));
            setNewDoc('');
          }}
        />
      </Card>
    </Screen>
  );
}
