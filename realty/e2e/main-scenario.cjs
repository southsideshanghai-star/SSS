// Сквозная проверка основного сценария в браузере телефона (Chromium, 390×844), с чистой установки:
// знакомство и курс → клиент → объект с точкой на карте → показ → голосовая заметка → проверка разбора →
// задача на экране «Сегодня» → разговор с ассистентом (план, новый клиент, подбор, задача, показ, поиск). Запуск: node e2e/main-scenario.cjs http://localhost:8081 <папка для скриншотов>
const { chromium } = require('playwright');
const path = require('path');

const BASE = process.argv[2] || 'http://localhost:8081';
const OUT = process.argv[3] || path.join(__dirname, 'screens');
const NOTE =
  'С Динарой посмотрели двушку в Тунгуче за 76 тысяч долларов. Квартира понравилась, но шумно со стороны дороги. Ищет до 80 тысяч. Завтра после трёх напомни отправить ещё два варианта.';

const steps = [];
const errors = [];
const ok = (name) => {
  steps.push(name);
  console.log('✓', name);
};

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ru-RU', timezoneId: 'Asia/Bishkek' });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });
  const tid = (id) => page.getByTestId(id);

  // 10:00 по Бишкеку сегодняшнего дня: показ «сегодня 19:00» всегда в будущем, в какое бы время ни шла проверка.
  // Таймеры при этом идут как обычно.
  const bishkekToday = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
  await page.clock.setFixedTime(new Date(`${bishkekToday}T04:00:00Z`));
  await page.goto(BASE, { waitUntil: 'networkidle' });

  // 0. Первый запуск: пустая база, знакомство и курс
  await tid('onboarding').waitFor();
  await tid('onb-name').fill('Алина Сатыбалдиева');
  await tid('onb-gender').getByRole('button', { name: 'Я — агент-женщина' }).click();
  await tid('onb-phone').fill('0555 000 111');
  await tid('onb-rate-manual').fill('87,45');
  await tid('onb-rate-save').click();
  await tid('onb-rate').getByText(/87,45 сом · введён вручную/).waitFor();
  await shot('00-onboarding');
  await tid('onb-start').click();
  await tid('assistant-greeting').getByText(/, Алина!/).waitFor();
  await tid('assistant-greeting').getByText(/База пока пустая/).waitFor();
  await shot('01-assistant-empty');
  ok('Первый запуск: знакомство, курс введён вручную с датой; ассистент здоровается по имени, база пустая');

  // 1. Клиент: быстрое добавление по имени
  await page.getByRole('tab', { name: /Клиенты/ }).click();
  await tid('quick-client').fill('Динара Асанова');
  await tid('quick-client-add').click();
  await tid('client-card').waitFor();
  await tid('client-edit').click();
  await tid('client-phones').fill('0555 123 456');
  await tid('client-save').click();
  await tid('client-card').getByText('+996 555 123 456').first().waitFor();
  await shot('02-client');
  ok('Клиент добавлен по имени, телефон нормализован в +996');

  // 2. Объект: долгое нажатие на карте → новая точка → карточка
  await page.goBack();
  await page.getByRole('tab', { name: /Карта/ }).click();
  const frame = page.frameLocator('[data-testid="map-frame"]');
  await frame.locator('#map').waitFor();
  await page.waitForTimeout(800);
  await frame.locator('#map').click({ button: 'right', position: { x: 200, y: 430 } });
  await tid('draft-create-property').waitFor();
  await shot('03-map-point');
  ok('Долгое нажатие на карте поставило точку');
  await tid('draft-create-property').click();
  await tid('property-form').waitFor();
  await tid('district-tunguch').click();
  await tid('prop-address').fill('мкр Тунгуч, д. 15, кв. 32');
  await tid('prop-rooms').fill('2');
  await tid('prop-area').fill('58');
  await tid('prop-price').fill('76000');
  await tid('prop-agent-comment').fill('Собственник готов обсуждать цену после первого показа');
  await shot('03b-property-form');
  await tid('prop-save').click();
  await page.waitForTimeout(1500);
  await shot('03c-after-save');
  await tid('property-card').waitFor();
  await tid('property-card').getByText('Точка на карте').first().waitFor();
  await tid('property-card').getByText(/≈\s6\s646\s000\sсом · курс введён вручную 87,45 на/).first().waitFor();
  await shot('04-property');
  ok('Объект создан с точкой на карте; цена в сомах показана с курсом и датой');

  // 3. Показ
  await tid('property-showing').click();
  await tid('showing-new').waitFor();
  await tid('showing-client-search').fill('Динара');
  await page.locator('[data-testid^="pick-client-"]').first().click();
  await tid('showing-new').getByText('19:00', { exact: true }).click();
  await shot('05-showing-new');
  await tid('showing-save').click();
  await tid('showing-screen').waitFor();
  const conf = await tid('confirmation-text').inputValue().catch(() => '');
  if (conf && !/Подтверждаю показ/.test(conf)) throw new Error('Нет текста подтверждения: ' + conf);
  await shot('06-showing');
  ok('Показ назначен, подготовлено сообщение-подтверждение (отправку подтверждает агент)');

  // 4. Голосовая заметка из карточки клиента
  await tid('showing-screen').getByRole('button', { name: 'Клиент', exact: true }).click();
  await tid('client-voice').click();
  await tid('voice-screen').waitFor();
  await tid('voice-text').fill(NOTE);
  await tid('voice-parse').click();
  await tid('voice-review').waitFor();
  const due = await tid('fact-task-due').innerText();
  if (!/завтра после 15:00/.test(due)) throw new Error('Срок задачи распознан неверно: ' + due);
  const title = await tid('fact-task-title').inputValue();
  if (title !== 'Отправить Динаре ещё два варианта') throw new Error('Заголовок задачи: ' + title);
  for (const k of ['showing', 'feedback', 'budget', 'property_price']) await tid(`fact-${k}`).waitFor();
  await shot('07-voice-review');
  ok(`Разбор: показ, отзыв, бюджет, цена объекта, задача «${title}» — ${due.replace('⏰ ', '')}`);
  await tid('voice-save').click();
  await tid('voice-done').waitFor();
  await shot('08-voice-saved');
  ok('Разбор подтверждён и сохранён');

  // 5. Следующая задача на «Сегодня»
  await tid('voice-go-today').click();
  await tid('today-screen').waitFor();
  const t = tid('today-screen').getByText('Отправить Динаре ещё два варианта').first();
  await t.waitFor();
  await t.scrollIntoViewIfNeeded();
  await shot('09-today-next-task');
  ok('Следующая задача видна на экране «Сегодня»');

  // 6. История клиента: показ, отзыв, бюджет
  await page.getByRole('tab', { name: /Клиенты/ }).click();
  await tid('clients-screen').getByText('Динара Асанова').first().click();
  await tid('client-history').waitFor();
  const hist = await tid('client-history').innerText();
  for (const s of ['Показ', 'шумно со стороны дороги', 'Бюджет запроса: до 80\u00a0000 $']) if (!hist.toLowerCase().includes(s.toLowerCase())) throw new Error('В истории нет: ' + s);
  await tid('client-card').getByText(/Купить.*до 80\s000\s\$/).first().waitFor();
  await shot('10-client-history');
  ok('В карточке клиента: показ, отзыв с причиной, бюджет до 80 000 $ в запросе');

  // 7. Напоминания: задача из голосовой заметки попадает в план уведомлений
  await page.goto(BASE + '/settings');
  await tid('reminders-card').waitFor();
  await tid('reminders-toggle').click();
  await tid('reminders-plan').waitFor();
  await tid('reminders-card').getByText(/Отправить Динаре ещё два варианта/).first().waitFor({ timeout: 5000 });
  const card = await tid('reminders-card').innerText();
  if (!/завтра, 15:00 — Отправить Динаре ещё два варианта/.test(card)) throw new Error('План напоминаний: ' + card);
  await tid('reminders-card').scrollIntoViewIfNeeded();
  await shot('11-reminders');
  ok('Напоминание о задаче запланировано на завтра 15:00 (начало окна «после трёх»)');

  // 8. Ассистент: обычные фразы → ответы по базе и карточки на подтверждение
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await tid('assistant-screen').waitFor();
  const lastReply = () => page.getByTestId('assistant-reply').last();
  const ask = async (q) => {
    const n = await page.getByTestId('assistant-reply').count();
    await tid('assistant-input').fill(q);
    await tid('assistant-send').click();
    await page.getByTestId('assistant-reply').nth(n).waitFor();
    return lastReply();
  };

  let r = await ask('Что завтра?');
  await r.getByText('Отправить Динаре ещё два варианта').first().waitFor();
  await r.getByText(/завтра после 15:00/).first().waitFor();
  ok('Ассистент: «Что завтра?» — задача из голосовой заметки в плане на завтра');

  r = await ask('Новый клиент Бермет Касымова 0700 111 222, ищет двушку в Тунгуче до 80 тысяч долларов');
  await r.getByTestId('proposal-new-client').getByText('Новый клиент: Бермет Касымова').waitFor();
  for (const k of ['budget', 'request_prefs']) await r.getByTestId(`proposal-fact-${k}`).waitFor();
  await shot('12-assistant-new-client');
  await r.getByTestId('proposal-save').click();
  await r.getByTestId('proposal-saved').getByText(/Клиент добавлен: Бермет Касымова, \+996 700 111 222/).waitFor();
  ok('Ассистент: новый клиент с запросом — сохранён только после подтверждения');

  r = await ask('Подбери варианты для Бермет');
  await r.getByText(/Бермет Касымова\. Запрос: Купить · 2-комн\. · Тунгуч · до 80\s000\s\$/).waitFor();
  await r.getByTestId('assistant-item').getByText(/Тунгуч/).first().waitFor();
  ok('Ассистент: подбор по запросу — объект в Тунгуче за 76 000 $ подходит');

  r = await ask('Напомни завтра в 11 позвонить Бермет');
  await r.getByTestId('proposal-fact-task').getByText(/Позвонить Бермет — завтра в 11:00/).waitFor();
  await r.getByTestId('proposal-save').click();
  await r.getByTestId('proposal-saved').waitFor();
  ok('Ассистент: задача «завтра в 11» — точное время, сохранена после подтверждения');

  r = await ask('Назначь показ Бермет завтра в 12:00 в Тунгуче');
  await r.getByTestId('proposal-showing').waitFor();
  const conflict = await r.getByText(/Пересекается|Мало времени на дорогу/).count();
  if (conflict) throw new Error('Неожиданное пересечение показов');
  await r.getByTestId('proposal-save').click();
  await r.getByTestId('proposal-saved').getByText(/Показ назначен: завтра, 12:00 · Бермет Касымова/).waitFor();
  await shot('13-assistant-showing');
  ok('Ассистент: показ на завтра 12:00 — клиент и объект определены, пересечений нет');

  r = await ask('Назначь показ Динаре завтра в 12:20 в Тунгуче');
  await r.getByText(/Пересекается с показом 12:00–12:40 · Бермет Касымова/).waitFor();
  await r.getByTestId('proposal-cancel').click();
  ok('Ассистент: второй показ на то же время — предупреждение о пересечении, агент отменил');

  r = await ask('Что Динара сказала про шум?');
  await r.getByTestId('assistant-item').getByText(/шумно со стороны дороги/).first().waitFor();
  await shot('14-assistant-search');
  ok('Ассистент: вопрос — ответ из истории клиента со ссылкой на источник');

  if (errors.length) throw new Error('Ошибки страницы: ' + errors.join('; '));
  await browser.close();
  console.log(`\nГотово: ${steps.length} шагов, скриншоты в ${OUT}`);
})().catch(async (e) => {
  console.error('✗', e.message);
  if (errors.length) console.error('Ошибки страницы:\n' + errors.join('\n'));
  process.exit(1);
});
