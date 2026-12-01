import fs from 'node:fs';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');

let cfg;
let instance;
try {
  cfg = loadConfig();
  instance = createApp(cfg);
} catch (err) {
  console.error(`\n⚠️  Ошибка настройки: ${err.message}\n   См. .env.example и README.md\n`);
  process.exit(1);
}

const { app, wa, runReminders, close } = instance;

const server = app.listen(cfg.port, () => {
  console.log(`🏋️  Календарь тренировок: ${cfg.baseUrl} (порт ${cfg.port})`);
  console.log(`   Пользователи: ${cfg.users.map((u) => `${u.name} (+${u.phone})`).join(', ')}`);
  console.log(`   WhatsApp: ${wa.live ? wa.provider : 'не подключён — сообщения и коды входа печатаются здесь, в логе'}`);
  console.log(`   Часовой пояс: ${cfg.timezone}; напоминания: ${cfg.reminderMinutes ? `за ${cfg.reminderMinutes} мин` : 'выкл.'}`);
});

const timer = setInterval(() => {
  runReminders().catch((err) => console.error('[reminders]', err));
}, 60_000);

function shutdown() {
  clearInterval(timer);
  close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
