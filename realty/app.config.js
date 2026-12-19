// Конфигурация берётся из app.json. Для сборки одной страницей (ARTIFACT_BUILD=1)
// маршруты собираются в общий бандл, без подгрузки отдельных файлов.
module.exports = ({ config }) => {
  if (process.env.ARTIFACT_BUILD !== '1') return config;
  return {
    ...config,
    plugins: config.plugins.map((p) => (p === 'expo-router' ? ['expo-router', { asyncRoutes: { web: false, default: false } }] : p)),
  };
};
