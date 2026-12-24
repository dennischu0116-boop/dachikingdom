export const SPA_ADSENSE_SLOTS = Object.freeze({
  'throne-left': '8246994281',
  'throne-right': '8352779377',
  'throne-bottom': '1787371029'
});

export type SpaAdsConfig = {
  allowedHostnames: string[];
  hostnameAllowed: boolean;
  live: boolean;
  preview: boolean;
  publisherId: string;
};

const normalizeHosts = (value: string | undefined) => String(value || '')
  .split(',')
  .map(host => host.trim().toLowerCase())
  .filter(Boolean);

export const resolveSpaAdsConfig = (
  env: Record<string, string | boolean | undefined>,
  hostname: string,
  production: boolean
): SpaAdsConfig => {
  const publisherId = String(env.VITE_ADSENSE_PUBLISHER_ID || '').trim();
  const allowedHostnames = normalizeHosts(String(env.VITE_ADSENSE_ALLOWED_HOSTS || 'daqingkingdom.pages.dev'));
  const hostnameAllowed = allowedHostnames.includes(String(hostname || '').trim().toLowerCase());
  const publisherValid = /^ca-pub-\d{16}$/.test(publisherId);
  const live = production && env.VITE_ADSENSE_LIVE === 'true' && publisherValid && hostnameAllowed;
  const preview = !live && env.VITE_ADSENSE_PREVIEW_MODE === 'true';
  return { allowedHostnames, hostnameAllowed, live, preview, publisherId: live ? publisherId : '' };
};

export const installSpaAds = () => {
  const config = resolveSpaAdsConfig(import.meta.env, globalThis.location?.hostname || '', import.meta.env.PROD);
  globalThis.QING_WEB_CONTENT_SITE = true;
  globalThis.QING_DISPLAY_AD_PREVIEW_MODE = config.preview;
  globalThis.QING_ADSENSE_LIVE = config.live;
  globalThis.QING_ADSENSE_PUBLISHER_ID = config.publisherId;
  globalThis.QING_ADSENSE_SLOTS = SPA_ADSENSE_SLOTS;

  if (config.live && !document.querySelector('script[data-qing-adsense]')) {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.qingAdsense = 'true';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(config.publisherId)}`;
    document.head.append(script);
  }
  return config;
};
