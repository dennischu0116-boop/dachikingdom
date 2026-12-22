import { installCrazyGamesBridge } from '../src/crazygames/bridge';
import { installGlobalApiBridge } from '../src/global-api/client';

async function bootstrap() {
  const bridge = await installCrazyGamesBridge({
    adsTestEnabled: import.meta.env.DEV && import.meta.env.VITE_CRAZYGAMES_ADS_TEST_ENABLED === 'true'
  });
  globalThis.QING_PLATFORM_LOCALE = bridge.locale || 'en';

  installGlobalApiBridge({
    baseUrl: bridge.offlineMode ? '' : import.meta.env.VITE_GLOBAL_API_BASE_URL,
    development: import.meta.env.DEV,
    getAuthToken: bridge.getUserToken,
    authScheme: 'CrazyGames'
  });

  await import('../src/generated/CrazyGamesGame');
  bridge.loadingStop();
}

bootstrap().catch(error => {
  console.error('CrazyGames 遊戲初始化失敗：', error);
  const root = document.getElementById('root');
  if (root) root.textContent = 'The game failed to load. Please refresh the page.';
});
