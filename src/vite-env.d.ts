/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_ENVIRONMENT?: 'disabled' | 'test' | 'production';
  readonly VITE_FIREBASE_EXPECTED_TEST_PROJECT_ID?: string;
  readonly VITE_FIREBASE_PRODUCTION_PROJECT_ID?: string;
  readonly VITE_FIREBASE_USE_EMULATORS?: string;
  readonly VITE_FIREBASE_AUTH_EMULATOR_URL?: string;
  readonly VITE_FIRESTORE_EMULATOR_HOST?: string;
  readonly VITE_FIRESTORE_EMULATOR_PORT?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_GLOBAL_API_BASE_URL?: string;
  readonly VITE_CRAZYGAMES_ADS_TEST_ENABLED?: string;
  readonly VITE_ADSENSE_PUBLISHER_ID?: string;
  readonly VITE_ADSENSE_LIVE?: string;
  readonly VITE_ADSENSE_PREVIEW_MODE?: string;
  readonly VITE_ADSENSE_ALLOWED_HOSTS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare global {
  var QING_IMAGE_BETA_ASSET_BASE: string;
  var QING_AUDIO_ASSET_BASE: string;
  var QING_CINEMATIC_ASSET_BASE: string;
  var qingFirebase: {
    configured: boolean;
    environment: string;
    usingEmulators: boolean;
    disabledReason: string;
    invoke: (method: string, ...args: unknown[]) => Promise<unknown>;
    loginWithGoogle: () => Promise<unknown>;
    getIdToken?: () => Promise<string>;
    loginWithEmulatorGoogle?: (profile?: { id?: string; email?: string; name?: string }) => Promise<unknown>;
    getEmulatorAuthState?: () => Promise<unknown>;
    setEmulatorNetworkEnabled?: (enabled: boolean) => Promise<void>;
  };
  var google: {
    script: {
      run: unknown;
    };
  };
  var QING_PLATFORM_KIND: 'gas' | 'web' | 'offline' | 'crazygames' | 'crazygames-mock';
  var QING_WEB_CONTENT_SITE: boolean;
  var QING_DISPLAY_AD_PREVIEW_MODE: boolean;
  var QING_ADSENSE_LIVE: boolean;
  var QING_ADSENSE_PUBLISHER_ID: string;
  var QING_ADSENSE_SLOTS: Readonly<Record<string, string>>;
  var QING_PLATFORM_LOCALE: string;
  var QING_PLATFORM_CONTRACT: unknown;
  var qingPlatform: Record<string, unknown>;
  var qingPlatformCall: (service: string, method: string, ...args: unknown[]) => Promise<unknown>;
  var qingGlobalApi: {
    configured: boolean;
    baseUrl: string;
    invoke: (method: string, ...args: unknown[]) => Promise<unknown>;
    clearCache: () => void;
  };
  var CrazyGames: { SDK: any } | undefined;
  var qingCrazyGames: {
    configured: boolean;
    environment: string;
    locale: string;
    offlineMode: boolean;
    invoke: (method: string, ...args: unknown[]) => Promise<any>;
    login: () => Promise<any>;
    getUserToken: () => Promise<string>;
    localSave: Record<string, any>;
    gameplayStart: () => void;
    gameplayStop: () => void;
    loadingStop: () => void;
    ads: Record<string, any>;
    dispose: () => void;
  };
}

export {};

