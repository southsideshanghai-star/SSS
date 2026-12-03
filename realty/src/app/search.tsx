// Поиск по своей базе обычным языком. Каждый ответ ссылается на источник;
// если подтверждения в базе нет — так и говорится.
import { router } from 'expo-router';
import { useState } from 'react';
import { search, type SearchAnswer, type SourceRef } from '@/domain/search';
import { getData } from '@/store/store';
import { isServerConfigured } from '@/services/server';
import { Btn, C, Card, Chip, Empty, Field, H2, Row, Screen, T } from '@/ui/kit';

const EXAMPLES = ['Кому подходит двушка в Асанбае до 85 тысяч?', 'Что Айжан сказала про кухню после последнего показа?', 'Какие сделки на этой неделе ждут документов?', 'ПСО в Джале'];

function openSource(s: SourceRef) {
  switch (s.type) {
    case 'client':
      return router.push(`/client/${s.id}`);
    case 'property':
      return router.push(`/property/${s.id}`);
    case 'interaction':
      return s.clientId ? router.push(`/client/${s.clientId}`) : s.propertyId ? router.push(`/property/${s.propertyId}`) : undefined;
    case 'voice':
      return undefined;
    case 'deal':
      return router.push(`/deal/${s.id}`);
    case 'document':
      return router.push(`/document/${s.id}`);
  }
}

const SOURCE_LABEL: Record<SourceRef['type'], string> = { client: 'карточка клиента', property: 'карточка объекта', interaction: 'запись в истории', voice: 'голосовая заметка', deal: 'сделка', document: 'документ' };

export default function SearchScreen() {
  const [q, setQ] = useState('');
  const [ans, setAns] = useState<SearchAnswer | null>(null);
  const run = (query = q) => {
    if (!query.trim()) return;
    setQ(query);
    setAns(search(getData(), query, new Date()));
  };
  return (
    <Screen testID="search-screen">
      <Field testID="search-input" value={q} onChangeText={setQ} placeholder="Спросите о своей базе" onSubmitEditing={() => run()} returnKeyType="search" />
      <Btn title="Найти" icon="🔎" onPress={() => run()} testID="search-run" />
      <Row wrap gap={6}>
        {EXAMPLES.map((e) => (
          <Chip key={e} label={e} onPress={() => run(e)} />
        ))}
      </Row>
      {ans ? (
        <>
          <Card tone={ans.hits.length ? 'primary' : 'warn'} testID="search-summary">
            <T bold>{ans.summary}</T>
            {ans.filters.length ? (
              <Row wrap gap={6}>
                {ans.filters.map((f) => (
                  <Chip key={f} label={f} tone="info" />
                ))}
              </Row>
            ) : null}
          </Card>
          {ans.hits.length ? <H2>Источники</H2> : null}
          {ans.hits.map((h, i) => (
            <Card key={i} onPress={() => openSource(h.source)} testID={`search-hit-${i}`}>
              <T bold>{h.title}</T>
              {h.detail ? <T small sub>{h.detail}</T> : null}
              {h.quote ? <T style={{ fontStyle: 'italic' }}>«{h.quote.trim()}»</T> : null}
              <T small style={{ color: C.info }}>Источник: {SOURCE_LABEL[h.source.type]} →</T>
            </Card>
          ))}
        </>
      ) : (
        <Empty text="Например: «Кому подходит двушка в Асанбае до 85 тысяч?»" />
      )}
      <T small faint>
        Поиск идёт только по вашим данным на этом устройстве: точные фильтры (комнаты, район, цена, даты, статусы) и поиск по словам в заметках и расшифровках.
        {isServerConfigured() ? ' Смысловой поиск на сервере учитывает права доступа.' : ' Смысловой поиск включится после подключения сервера; доступ там ограничен правами пользователя.'}
      </T>
    </Screen>
  );
}
