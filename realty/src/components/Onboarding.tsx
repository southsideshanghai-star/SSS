// Первый запуск: знакомство с агентом и курс доллара. Примерных данных нет — база пустая,
// агент сразу вносит своих клиентов и объекты (голосом или вручную).
import { useState } from 'react';
import { View } from 'react-native';
import { CITIES } from '@/domain/geo';
import { parseRateInput, rateText } from '@/domain/money';
import { normalizePhone } from '@/domain/ops';
import { hasRate } from '@/domain/state';
import { formatDateRu, localDate } from '@/domain/time';
import type { FxRate } from '@/domain/types';
import { fetchFx } from '@/services/fx';
import { useStore } from '@/store/store';
import { Btn, C, Card, Chip, Field, H1, Row, Screen, Segmented, T } from '@/ui/kit';
import { toast } from '@/ui/toast';

export function Onboarding() {
  const settings = useStore((s) => s.settings);
  const fx = useStore((s) => s.fx);
  const update = useStore((s) => s.update);
  const [name, setName] = useState(settings.agentName);
  const [gender, setGender] = useState(settings.agentGender);
  const [phone, setPhone] = useState(settings.agentPhone ?? '');
  const [cityId, setCityId] = useState(settings.cityId);
  const [rate, setRate] = useState<FxRate | null>(hasRate(fx) ? fx : null);
  const [manual, setManual] = useState('');
  const [loading, setLoading] = useState(false);

  const loadNbkr = async () => {
    setLoading(true);
    const r = await fetchFx();
    setLoading(false);
    if (r) setRate(r);
    else toast('Курс НБКР сейчас не загрузился. Введите его вручную — его можно обновить позже в настройках.');
  };

  const saveManual = () => {
    const v = parseRateInput(manual);
    if (v == null) return toast('Сколько сомов за 1 доллар? Например, 87,45');
    setRate({ usdKgs: v, date: localDate(), source: 'введён вручную' });
  };

  const start = () => {
    const agentName = name.trim();
    if (!agentName) return toast('Как вас зовут? Имя нужно для подписи в сообщениях клиентам.');
    const agentPhone = phone.trim() ? normalizePhone(phone) : undefined;
    update((s) => ({
      ...s,
      fx: rate ?? s.fx,
      settings: {
        ...s.settings,
        agentName,
        agentGender: gender,
        agentPhone,
        cityId,
        watermark: s.settings.watermark || [agentName, agentPhone].filter(Boolean).join(' · '),
        onboarded: true,
      },
    }));
  };

  return (
    <Screen testID="onboarding">
      <View style={{ gap: 6, paddingTop: 24 }}>
        <H1>Ассистент агента недвижимости</H1>
        <T sub>
          Ведёт клиентов, объекты, показы и задачи. Понимает голосовые заметки, напоминает о делах, готовит тексты для клиентов и объявлений — отправляете их вы.
        </T>
      </View>

      <Card>
        <T bold>Давайте познакомимся</T>
        <Field testID="onb-name" label="Как вас зовут" value={name} onChangeText={setName} placeholder="Имя и фамилия" autoCapitalize="words" />
        <Segmented
          testID="onb-gender"
          value={gender}
          onChange={setGender}
          options={[
            { value: 'f', label: 'Я — агент-женщина' },
            { value: 'm', label: 'Я — агент-мужчина' },
          ]}
        />
        <Field testID="onb-phone" label="Рабочий телефон (для подписи и водяного знака на фото)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0555 123 456" />
        <T small sub>Город</T>
        <Row wrap gap={6}>
          {CITIES.map((c) => (
            <Chip
              key={c.id}
              testID={`onb-city-${c.id}`}
              label={c.enabled ? c.name : `${c.name} · скоро`}
              active={cityId === c.id}
              onPress={c.enabled ? () => setCityId(c.id) : () => toast(`${c.name}: районы и ориентиры ещё не заполнены`)}
            />
          ))}
        </Row>
      </Card>

      <Card>
        <T bold>Курс доллара</T>
        <T small sub>Цены показываются в сомах и долларах; каждый пересчёт подписан курсом и его датой.</T>
        {rate ? (
          <T testID="onb-rate">
            1 $ = {rateText(rate.usdKgs)} сом · {rate.source} · на {formatDateRu(rate.date)}
          </T>
        ) : null}
        <Btn small testID="onb-rate-nbkr" title="Загрузить курс НБКР" loading={loading} onPress={loadNbkr} />
        <Row>
          <View style={{ flex: 1 }}>
            <Field testID="onb-rate-manual" value={manual} onChangeText={setManual} keyboardType="decimal-pad" placeholder="или вручную, например 87,45" />
          </View>
          <Btn small kind="secondary" testID="onb-rate-save" title="Сохранить" onPress={saveManual} />
        </Row>
        <T small faint>Официальный курс публикует Национальный банк на nbkr.kg. Без курса цены видны только в исходной валюте.</T>
      </Card>

      <Btn testID="onb-start" title="Начать работу" onPress={start} />
      <T small faint style={{ textAlign: 'center', color: C.faint }}>
        Данные хранятся на этом телефоне. Сервер для синхронизации, расшифровки звонков и умного поиска подключается в настройках.
      </T>
    </Screen>
  );
}
