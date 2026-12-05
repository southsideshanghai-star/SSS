// Обход всех экранов на заполненной базе: открываются без ошибок, ключевой текст на месте.
// В приложении примерных данных нет: перед загрузкой в хранилище браузера кладётся тестовый набор
// из tests/fixtures (e2e/write-fixture.ts), как будто агент внёс его сам.
// Запуск: node e2e/all-screens.cjs http://localhost:8081 <папка для скриншотов>
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:8081';
const OUT = process.argv[3] || path.join(__dirname, 'screens');

const ROUTES = [
  ['today', '/today', 'Ближайший показ'],
  ['report', '/report', 'Что сделать сегодня'],
  ['listing', '/listing/lst-hk-asanbai', 'История по дням'],
  ['listing-removed', '/listing/lst-ll-vostok', 'объявление снято'],
  ['import', '/import', 'Публичного API'],
  ['compare', '/compare/p-asanbai-82', 'Аналоги'],
  ['texts', '/message?propertyId=p-asanbai-82', 'Копировать'],
  ['after-showing', '/message?clientId=c-aizhan-t', 'добрый день'],
  ['developers', '/developers', 'Пример-Асанбай'],
  ['developer', '/developer/dev-toolor', 'Фактически'],
  ['deal', '/deal/d-golden', 'Требует сверки'],
  ['document', '/document/doc-encumbrance', 'расхождение'],
  ['photos', '/photos/p-asanbai-82', 'Добавить из галереи'],
  ['settings', '/settings', 'Интеграции'],
  ['showings', '/showings', 'Назначить показ'],
  ['tasks', '/tasks', 'Открытые'],
  ['showing', '/showing/s-aizhan-today', 'Подтверждение клиенту'],
  ['client-two-requests', '/client/c-bakyt', 'Продать'],
  ['property', '/property/p-golden', 'Мой комментарий'],
  ['property-sparse', '/property/p-kokzhar-house', 'Не заполнено'],
  ['objects', '/objects', 'Добавить объект'],
  ['clients', '/clients', 'Быстро добавить'],
  ['map-approx', '/map?propertyId=p-tsum-rent', 'Примерное расположение'],
];

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ru-RU', timezoneId: 'Asia/Bishkek' });
  // 10:00 по Бишкеку сегодняшнего дня: показ «сегодня 16:00» из тестового набора ещё впереди, в какое бы время ни шла проверка
  const bishkekToday = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
  const fixedNow = new Date(`${bishkekToday}T04:00:00Z`);
  const fixture = execFileSync(process.execPath, ['--import', 'tsx', path.join(__dirname, 'write-fixture.ts'), fixedNow.toISOString()], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8',
  });
  // один раз на вкладку: дальше приложение само сохраняет изменения
  await ctx.addInitScript(
    ({ key, value }) => {
      if (sessionStorage.getItem('e2e-fixture')) return;
      localStorage.setItem(key, value);
      sessionStorage.setItem('e2e-fixture', '1');
    },
    { key: 'realty-assistant-v1', value: fixture },
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  await page.clock.setFixedTime(fixedNow);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByTestId('assistant-screen').waitFor();
  let failed = 0;
  for (const [name, route, text] of ROUTES) {
    await page.goto(BASE + route, { waitUntil: 'networkidle' });
    try {
      await page.getByText(text).first().waitFor({ timeout: 8000 });
      console.log('✓', name);
    } catch {
      failed++;
      console.log('✗', name, '— нет текста:', text);
    }
    await page.screenshot({ path: path.join(OUT, `screen-${name}.png`) });
  }
  // поиск: ответ со ссылкой на источник и честное «нет подтверждения»
  await page.goto(BASE + '/search', { waitUntil: 'networkidle' });
  await page.getByTestId('search-input').fill('Что Айжан сказала про кухню после последнего показа?');
  await page.getByTestId('search-run').click();
  await page.getByText('Источник:').first().waitFor();
  console.log('✓ search: ответ со ссылкой на источник');
  await page.getByTestId('search-input').fill('Кто ищет дом с бассейном в Оше?');
  await page.getByTestId('search-run').click();
  await page.getByTestId('search-summary').waitFor();
  const noData = (await page.getByTestId('search-summary').innerText()).split('\n')[0];
  if (/нет данных|Подтверждения в базе нет/.test(noData)) console.log('✓ search: на вопрос без данных — честный ответ:', noData);
  else {
    failed++;
    console.log('✗ search: на вопрос без данных ответ', noData);
  }
  await page.screenshot({ path: path.join(OUT, 'screen-search.png') });
  // ассистент на заполненной базе: план дня, однофамилицы, черновик объявления
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const ask = async (q) => {
    const n = await page.getByTestId('assistant-reply').count();
    await page.getByTestId('assistant-input').fill(q);
    await page.getByTestId('assistant-send').click();
    await page.getByTestId('assistant-reply').nth(n).waitFor();
    return page.getByTestId('assistant-reply').last();
  };
  const check = async (name, fn) => {
    try {
      await fn();
      console.log('✓', name);
    } catch (e) {
      failed++;
      console.log('✗', name, '—', e.message.split('\n')[0]);
    }
  };
  await check('assistant: план на сегодня с показом', async () => {
    const r = await ask('Что у меня сегодня?');
    await r.getByText(/16:00 — показ · Айжан Токтосунова/).waitFor({ timeout: 5000 });
  });
  await check('assistant: однофамилицы — второй кандидат одним касанием', async () => {
    const r = await ask('Подбери варианты для Айжан');
    await r.getByText('Подбери варианты для Айжан (Айжан Мамбетова)').click({ timeout: 5000 });
    await page.getByTestId('assistant-reply').last().getByText(/^Айжан Мамбетова\./).waitFor({ timeout: 5000 });
  });
  await check('assistant: черновик объявления из карточки', async () => {
    const r = await ask('Напиши объявление для двушки в Асанбае за 82 тысячи');
    await r.getByTestId('proposal-text').waitFor({ timeout: 5000 });
  });
  await page.screenshot({ path: path.join(OUT, 'screen-assistant.png') });
  // сравнение: исключение аналога пересчитывает оценку
  await page.goto(BASE + '/compare/p-asanbai-82', { waitUntil: 'networkidle' });
  const before = await page.getByTestId('cma-summary').innerText();
  await page.locator('[data-testid^="comp-toggle-"]').first().click();
  await page.waitForTimeout(300);
  const after = await page.getByTestId('cma-summary').innerText();
  console.log(before !== after ? '✓ compare: исключение аналога пересчитало оценку' : '✗ compare: оценка не изменилась');
  if (before === after) failed++;
  if (errors.length) {
    console.log('Ошибки страницы:\n' + errors.join('\n'));
    failed++;
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
