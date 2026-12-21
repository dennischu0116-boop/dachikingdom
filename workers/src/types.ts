export type PlatformNamespace = 'firebase' | 'crazygames';
export type LeaderboardMetric = 'UNITY' | 'TREASURY' | 'MINISTER' | 'CHILD' | 'REIGN' |
  'FOREIGN' | 'ENDLESS' | 'MERIT' | 'CHALLENGE';

export interface Env {
  DB: D1Database;
  APP_ENV: 'development' | 'test' | 'production';
  API_VERSION: string;
  ALLOWED_ORIGINS: string;
  FIREBASE_PROJECT_IDS: string;
  RANKED_WRITES_ENABLED: string;
  MOCK_AUTH_ENABLED: string;
  MOCK_AUTH_SECRET?: string;
  FIREBASE_JWKS_JSON?: string;
  CRAZYGAMES_GAME_ID?: string;
  CRAZYGAMES_JWKS_JSON?: string;
  CRAZYGAMES_PUBLIC_KEY_JSON?: string;
}

export interface Actor {
  platform: PlatformNamespace;
  subject: string;
  identityNamespace: string;
  actorKey: string;
  tokenType: 'firebase' | 'crazygames' | 'crazygames-fixture';
  authProvider: string;
  rankedEligible: boolean;
}

export interface ApiMeta {
  apiVersion: string;
  requestId: string;
  generatedAt: string;
  nextCursor?: string;
}
