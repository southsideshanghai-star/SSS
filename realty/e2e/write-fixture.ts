// Данные для обхода экранов в браузере: тестовый набор из tests/fixtures без пометки isDemo,
// как будто агент внёс их сам, и пройденное знакомство. Печатает JSON в формате хранилища приложения.
// Запуск: node --import tsx e2e/write-fixture.ts <момент ISO>
import { buildSampleData } from '../tests/fixtures/sample';
import type { DataState } from '../src/domain/state';

const at = new Date(process.argv[2] || Date.now());
const sample = buildSampleData(at);
const state = Object.fromEntries(
  Object.entries(sample).map(([k, v]) => [k, Array.isArray(v) ? v.map((r) => ({ ...r, isDemo: false })) : v]),
) as unknown as DataState;
state.settings = { ...state.settings, agentName: 'Алина Сатыбалдиева', agentGender: 'f', agentPhone: '+996 555 000 111', watermark: 'Алина · +996 555 000 111', onboarded: true };

process.stdout.write(JSON.stringify({ state, version: 2 }));
