import { installCrazyGamesBridge } from '../src/crazygames/bridge';
import { installGlobalApiBridge } from '../src/global-api/client';

async function bootstrap() {
  const bridge = await installCrazyGamesBridge({
    adsTestEnabled: import.meta.env.DEV && import.meta.env.VITE_CRAZYGAMES_ADS_TEST_ENABLED === 'true'
  });

  installGlobalApiBridge({
    baseUrl: import.meta.env.VITE_GLOBAL_API_BASE_URL,
    development: import.meta.env.DEV,
    getAuthToken: bridge.getUserToken,
    authScheme: 'CrazyGames'
  });

  await import('../src/generated/CrazyGamesGame');
}

bootstrap().catch(error => {
  console.error('CrazyGames 遊戲初始化失敗：', error);
  const root = document.getElementById('root');
  if (root) root.textContent = '遊戲載入失敗，請重新整理頁面。';
});
