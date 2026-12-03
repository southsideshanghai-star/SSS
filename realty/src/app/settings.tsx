// Настройки: город, время отчёта, данные агента для подписей и водяного знака,
// курс валют, подключение сервера, статус интеграций, демо-данные.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { CITIES } from '@/domain/geo';
import { DEFAULT_REMINDERS } from '@/domain/reminders';
import { formatDateRu, humanDateTime, localDate } from '@/domain/time';
import type { ReminderSettings, Settings } from '@/domain/types';
import { syncReminders, useReminderStatus } from '@/components/ReminderHost';
import { deniedNote, reminderPermission, remindersNote, requestReminderPermission, type ReminderPermission } from '@/services/reminders';
import { fetchFx } from '@/services/fx';
import { isServerConfigured, sendLoginCode, signOut, useServerSession, verifyLoginCode } from '@/services/server';
import { pullFromServer, pushToServer } from '@/services/sync';
import { getData, useStore } from '@/store/store';
import { Banner, Btn, C, Card, Chip, Field, H2, Row, Screen, Segmented, T } from '@/ui/kit';
import { confirmAsync, copy } from '@/ui/actions';
import { useHasDemo } from '@/ui/hooks';
import { toast } from '@/ui/toast';

type Status = 'on' | 'import' | 'server' | 'login' | 'owner';
const STATUS: Record<Status, { label: string; tone: 'primary' | 'info' | 'warn' | 'danger' }> = {
  on: { label: 'работает', tone: 'primary' },
  import: { label: 'через импорт', tone: 'info' },
  server: { label: 'нужен сервер', tone: 'warn' },
  login: { label: 'нужен вход', tone: 'warn' },
  owner: { label: 'нужен доступ владельца', tone: 'danger' },
};

export default function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const fx = useStore((s) => s.fx);
  const update = useStore((s) => s.update);
  const setFx = useStore((s) => s.setFx);
  const resetDemo = useStore((s) => s.resetDemo);
  const clearDemo = useStore((s) => s.clearDemo);
  const hasDemo = useHasDemo();
  const [draft, setDraft] = useState<Settings>(settings);
  const [rate, setRate] = useState(String(fx.usdKgs));
  const server = isServerConfigured();
  const session = useServerSession();
  const srv: Status = server ? (session ? 'on' : 'login') : 'server';
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v });

  const integrations: { name: string; status: Status; note: string }[] = [
    { name: 'Карта (OpenStreetMap, Leaflet)', status: 'on', note: 'Подложка OSM загружается из сети. Для коммерческой нагрузки нужен свой тайл-сервер или ключ провайдера (EXPO_PUBLIC_TILE_URL).' },
    { name: 'Маршрут: 2ГИС, Google, Яндекс', status: 'on', note: 'Открываются ссылкой в приложении карт.' },
    { name: 'Разбор заметок на телефоне', status: 'on', note: 'Правила для русского языка, без сети.' },
    { name: 'Распознавание речи', status: 'on', note: 'В браузере — встроенное распознавание (Chrome, Safari). В приложении — запись + сервер, либо микрофон клавиатуры.' },
    { name: 'Разбор заметок Claude', status: srv, note: 'Edge Function parse-note; ключ Anthropic хранится только в секретах сервера.' },
    { name: 'Расшифровка аудио и звонков', status: srv, note: 'Edge Function transcribe; ключ сервиса распознавания — в секретах сервера.' },
    { name: 'OCR документов и скриншотов', status: srv, note: 'Edge Function ocr; файлы — в закрытом хранилище.' },
    { name: 'Курс НБКР', status: fx.source === 'НБКР' ? 'on' : server ? 'on' : 'server', note: 'На телефоне — напрямую с nbkr.kg; в браузере — через сервер (у НБКР нет CORS).' },
    { name: 'Статистика House.kg', status: 'import', note: 'Публичного API нет. Таблица или скриншот из кабинета; автоматический сбор — только с доступом владельца аккаунта и с соблюдением правил площадки.' },
    { name: 'Статистика Lalafo', status: 'import', note: 'Публичного API нет; статистика объявления есть в кабинете (подробнее — в Pro). Импорт или доступ владельца.' },
    { name: 'Объявления для сравнения (рынок)', status: 'import', note: 'Импорт таблицы объявлений района. Автосбор с площадок требует их разрешения.' },
    { name: 'Поиск по базе на сервере', status: srv, note: 'Полнотекстовый поиск по своим заметкам, расшифровкам и документам — сразу; смысловой (pgvector) — с ключом эмбеддингов VOYAGE_API_KEY в секретах. Чужие записи в выдачу не попадают (RLS).' },
    { name: 'Напоминания на телефоне', status: 'on', note: 'Локальные уведомления о задачах, показах и ежедневном отчёте — без сервера и без сети. В браузере — пока страница открыта.' },
    { name: 'Push с сервера о готовом отчёте', status: 'owner', note: 'Нужен, когда статистику собирает сервер: доступы владельца к Expo Push (APNs/FCM). Напоминание о времени отчёта уже работает локально.' },
    { name: 'Синхронизация и закрытое хранилище', status: srv, note: 'Supabase: доступ только к своим записям (RLS), документы и записи звонков — в закрытых бакетах.' },
  ];

  return (
    <Screen testID="settings-screen">
      <H2>Город</H2>
      <Row wrap gap={6}>
        {CITIES.map((c) => (
          <Chip key={c.id} label={c.enabled ? c.name : `${c.name} · скоро`} active={draft.cityId === c.id} onPress={c.enabled ? () => set('cityId', c.id) : () => toast(`${c.name}: районы и ориентиры ещё не заполнены`)} />
        ))}
      </Row>
      <T small faint>Новый город добавляется справочником районов и ориентиров — экраны менять не нужно.</T>

      <H2>Агент</H2>
      <Card>
        <Field label="Имя для подписи" value={draft.agentName} onChangeText={(t) => set('agentName', t)} />
        <Segmented value={draft.agentGender} onChange={(v) => set('agentGender', v)} options={[{ value: 'f', label: 'Я — агент-женщина' }, { value: 'm', label: 'Я — агент-мужчина' }]} />
        <Field label="Телефон" value={draft.agentPhone ?? ''} onChangeText={(t) => set('agentPhone', t || undefined)} keyboardType="phone-pad" />
        <Field label="Водяной знак на фото" value={draft.watermark} onChangeText={(t) => set('watermark', t)} />
        <Field label="Время ежедневного отчёта (Бишкек)" value={draft.reportTime} onChangeText={(t) => set('reportTime', t)} placeholder="09:00" />
        <Segmented value={draft.defaultCurrency} onChange={(v) => set('defaultCurrency', v)} options={[{ value: 'USD', label: 'Цены в $' }, { value: 'KGS', label: 'Цены в сомах' }]} />
      </Card>

      <H2>Напоминания</H2>
      <RemindersCard />

      <H2>Курс</H2>
      <Card>
        <T>
          1 $ = {String(fx.usdKgs).replace('.', ',')} сом · {fx.source} · на {formatDateRu(fx.date)}
        </T>
        {fx.source !== 'НБКР' ? <T small style={{ color: C.warn }}>Это не официальный курс. Обновите курс НБКР или введите его вручную с датой.</T> : null}
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
          </View>
          <Btn
            small
            kind="secondary"
            title="Сохранить вручную"
            onPress={() => {
              const v = Number(rate.replace(',', '.'));
              if (!(v > 0)) return toast('Проверьте курс');
              setFx({ usdKgs: v, date: localDate(), source: 'введён вручную' });
            }}
          />
        </Row>
        <Btn
          small
          title="Обновить курс НБКР"
          onPress={async () => {
            const r = await fetchFx();
            if (r) {
              setFx(r);
              setRate(String(r.usdKgs));
              toast(`Курс НБКР на ${formatDateRu(r.date)}: ${r.usdKgs}`);
            } else toast('Не удалось получить курс НБКР. Остаётся сохранённый.');
          }}
        />
      </Card>

      <H2>Сервер</H2>
      <Card>
        <Field label="Адрес проекта Supabase" value={draft.serverUrl ?? ''} onChangeText={(t) => set('serverUrl', t.trim() || undefined)} autoCapitalize="none" placeholder="https://xxxx.supabase.co" />
        <Field label="Публичный ключ (anon)" value={draft.serverAnonKey ?? ''} onChangeText={(t) => set('serverAnonKey', t.trim() || undefined)} autoCapitalize="none" />
        <T small faint>Здесь указывается только публичный ключ. Ключи распознавания речи, Claude и OCR хранятся в секретах сервера и в приложение не попадают.</T>
      </Card>
      <Btn
        title="Сохранить настройки"
        onPress={() => {
          update((s) => ({ ...s, settings: { ...draft, reminders: s.settings.reminders } }));
          toast('Настройки сохранены');
        }}
        testID="settings-save"
      />
      {server ? <AccountCard email={session?.user.email} /> : null}

      <H2>Интеграции</H2>
      {integrations.map((i) => (
        <Card key={i.name}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T bold style={{ flex: 1 }}>{i.name}</T>
            <Chip label={STATUS[i.status].label} tone={STATUS[i.status].tone} />
          </Row>
          <T small sub>{i.note}</T>
        </Card>
      ))}

      <H2>Данные</H2>
      {hasDemo ? <Banner tone="warn" text="Демо-клиенты и объекты помечены «демо» и удаляются отдельно от ваших записей." /> : null}
      <Row wrap>
        <Btn
          kind="secondary"
          title={hasDemo ? 'Обновить демо-данные' : 'Показать демо-данные'}
          onPress={async () => {
            if (await confirmAsync('Демо-данные', 'Демо-записи будут пересозданы. Ваши записи не изменятся.')) {
              resetDemo();
              toast('Демо-данные загружены');
            }
          }}
        />
        {hasDemo ? (
          <Btn
            kind="danger"
            title="Убрать демо-данные"
            testID="clear-demo"
            onPress={async () => {
              if (await confirmAsync('Убрать демо?', 'Удалятся только записи с пометкой «демо».')) {
                clearDemo();
                toast('Демо-данные удалены');
              }
            }}
          />
        ) : null}
      </Row>
      <Btn kind="ghost" title="Скопировать резервную копию (JSON)" onPress={() => copy(JSON.stringify(getData()), 'Резервная копия')} />
    </Screen>
  );
}

function AccountCard({ email }: { email?: string }) {
  const [addr, setAddr] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!email) {
    return (
      <Card testID="account-card">
        <T bold>Вход в аккаунт</T>
        <T small sub>Без пароля: на почту придёт код. Данные на сервере видите только вы (и руководитель агентства — CRM без документов и записей).</T>
        <Field value={addr} onChangeText={setAddr} placeholder="почта" keyboardType="email-address" autoCapitalize="none" />
        {sent ? <Field value={code} onChangeText={setCode} placeholder="код из письма" keyboardType="number-pad" /> : null}
        {sent ? (
          <Btn small title="Войти" loading={busy === 'verify'} disabled={code.trim().length < 6} onPress={() => run('verify', async () => { await verifyLoginCode(addr, code); toast('Вы вошли'); })} />
        ) : (
          <Btn small title="Получить код" loading={busy === 'send'} disabled={!/.+@.+\..+/.test(addr)} onPress={() => run('send', async () => { await sendLoginCode(addr); setSent(true); toast('Код отправлен на почту'); })} />
        )}
      </Card>
    );
  }
  return (
    <Card testID="account-card">
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold style={{ flex: 1 }}>Аккаунт: {email}</T>
        <Btn small kind="ghost" title="Выйти" onPress={() => run('out', signOut)} />
      </Row>
      <T small sub>Демо-данные на сервер не отправляются. Синхронизация — по кнопке.</T>
      <Btn
        small
        title="Отправить на сервер"
        loading={busy === 'push'}
        onPress={async () => {
          if (!(await confirmAsync('Отправить данные на сервер?', 'Сервер станет копией ваших реальных записей с этого телефона: записи, удалённые здесь, будут удалены и на сервере.', 'Отправить'))) return;
          await run('push', async () => {
            const r = await pushToServer();
            toast(`Отправлено: ${r.sent}, удалено на сервере: ${r.deleted}${r.skipped.length ? `, не отправлено (связаны с демо): ${r.skipped.length}` : ''}`);
          });
        }}
      />
      <Btn
        small
        kind="secondary"
        title="Загрузить с сервера"
        loading={busy === 'pull'}
        onPress={async () => {
          if (!(await confirmAsync('Загрузить данные с сервера?', 'Ваши реальные записи на телефоне заменятся данными с сервера. Демо-данные останутся.', 'Загрузить'))) return;
          await run('pull', async () => {
            const n = await pullFromServer();
            toast(`Загружено записей: ${n}`);
          });
        }}
      />
    </Card>
  );
}

const LEADS = [
  { min: 30, label: '30 мин' },
  { min: 60, label: '1 час' },
  { min: 120, label: '2 часа' },
];

function RemindersCard() {
  const r = useStore((s) => s.settings.reminders) ?? DEFAULT_REMINDERS;
  const update = useStore((s) => s.update);
  const plan = useReminderStatus((s) => s.plan);
  const [perm, setPerm] = useState<ReminderPermission>();
  useEffect(() => {
    reminderPermission().then(setPerm, () => setPerm('unsupported'));
  }, []);
  const save = (patch: Partial<ReminderSettings>) => update((s) => ({ ...s, settings: { ...s.settings, reminders: { ...(s.settings.reminders ?? DEFAULT_REMINDERS), ...patch } } }));

  const toggle = async () => {
    if (r.enabled) {
      save({ enabled: false });
      toast('Напоминания выключены');
      return;
    }
    const ok = await requestReminderPermission();
    setPerm(await reminderPermission().catch(() => 'unsupported' as const));
    if (!ok) {
      toast('Уведомления запрещены. Разрешите их для приложения в настройках телефона.');
      return;
    }
    save({ enabled: true });
    await syncReminders(true);
    toast('Напоминания включены');
  };

  return (
    <Card testID="reminders-card">
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold style={{ flex: 1 }}>Уведомления на этом устройстве</T>
        <Chip label={r.enabled ? 'включены' : 'выключены'} active={r.enabled} onPress={toggle} testID="reminders-toggle" />
      </Row>
      {r.enabled ? (
        <>
          <Row wrap gap={6}>
            <Chip label="Задачи" active={r.tasks} onPress={() => save({ tasks: !r.tasks })} testID="reminders-tasks" />
            <Chip label="Показы" active={r.showings} onPress={() => save({ showings: !r.showings })} testID="reminders-showings" />
            <Chip label="Отчёт по публикациям" active={r.report} onPress={() => save({ report: !r.report })} testID="reminders-report" />
          </Row>
          {r.showings ? (
            <Row wrap gap={6} style={{ alignItems: 'center' }}>
              <T small sub>О показе заранее:</T>
              {LEADS.map((l) => (
                <Chip key={l.min} label={l.label} active={r.showingLeadMin === l.min} onPress={() => save({ showingLeadMin: l.min })} />
              ))}
            </Row>
          ) : null}
          <T small testID="reminders-plan">
            {plan.length ? `Запланировано на 7 дней: ${plan.length}. Ближайшие:` : 'Ближайшие 7 дней напоминать не о чем: у ваших записей (не демо) нет задач со сроком, показов и активных публикаций.'}
          </T>
          {plan.slice(0, 3).map((p) => (
            <T key={p.key} small sub>
              • {humanDateTime(p.at)} — {p.title}
            </T>
          ))}
        </>
      ) : null}
      {perm === 'denied' ? <T small style={{ color: C.warn }}>{deniedNote}</T> : null}
      <T small faint>
        {remindersNote} Задача «после трёх» напомнит в 15:00, «в три» — ровно в 15:00, задача на день без времени — в 9:00. Демо-записи не напоминают.
      </T>
    </Card>
  );
}
