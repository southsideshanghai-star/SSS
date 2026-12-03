// Поиск по своей базе обычным языком. Каждый ответ ссылается на источник;
// если подтверждения в базе нет — так и говорится.
import { router } from 'expo-router';
import { useState } from 'react';
import { search, type SearchAnswer, type SourceRef } from '@/domain/search';
import { getData } from '@/store/store';
import { callFunction, isServerConfigured, useServerSession } from '@/services/server';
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
  const [remote, setRemote] = useState<{ summary: string; hits: SearchAnswer['hits'] } | 'loading' | 'error' | null>(null);
  const session = useServerSession();
  const run = (query = q) => {
    if (!query.trim()) return;
    setQ(query);
    setAns(search(getData(), query, new Date()));
    // на сервере — поиск по синхронизированным данным с учётом прав доступа (RLS)
    if (session) {
      setRemote('loading');
      callFunction<{ summary: string; hits: SearchAnswer['hits'] }>('search', { query })
        .then(setRemote)
        .catch(() => setRemote('error'));
    } else setRemote(null);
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
          {remote === 'loading' ? <T small sub>Ищу в данных на сервере…</T> : null}
          {remote === 'error' ? <T small sub>Сервер поиска недоступен — показан ответ по данным телефона.</T> : null}
          {remote && typeof remote === 'object' ? (
            <>
              <H2>По данным на сервере</H2>
              <Card tone={remote.hits.length ? 'primary' : 'warn'} testID="search-remote">
                <T bold>{remote.summary}</T>
              </Card>
              {remote.hits.map((h, i) => (
                <Card key={`r${i}`} onPress={() => openSource(h.source)}>
                  <T bold>{h.title}</T>
                  {h.detail ? <T small sub>{h.detail}</T> : null}
                  {h.quote ? <T style={{ fontStyle: 'italic' }}>«{h.quote.trim()}»</T> : null}
                  <T small style={{ color: C.info }}>Источник: {SOURCE_LABEL[h.source.type]} →</T>
                </Card>
              ))}
            </>
          ) : null}
        </>
      ) : (
        <Empty text="Например: «Кому подходит двушка в Асанбае до 85 тысяч?»" />
      )}
      <T small faint>
        Поиск идёт только по вашим данным на этом устройстве: точные фильтры (комнаты, район, цена, даты, статусы) и поиск по словам в заметках и расшифровках.
        {session ? ' Дополнительно ищу по данным, отправленным на сервер: только ваши записи (RLS), ответ — только по найденным фрагментам.' : isServerConfigured() ? ' Войдите в аккаунт в настройках, чтобы искать и по данным на сервере.' : ' Поиск по данным на сервере (полнотекстовый и смысловой) включится после подключения сервера; доступ там ограничен правами пользователя.'}
      </T>
    </Screen>
  );
}
