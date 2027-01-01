// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'dist-artifact/*', 'supabase/functions/*', 'src/components/map/leafletAssets.ts', 'e2e/screens/*'],
  },
  {
    // сквозные проверки и сборочные скрипты выполняются в Node
    files: ['e2e/**/*.cjs', 'scripts/**/*.{js,mjs,cjs}', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
]);
