import type { LeaderboardMetric } from './types';

export const DYNASTY_RANKING_RULES_VERSION = 'dynasty-v1';
export const CAMPAIGN_RULES_VERSION = 1;
export const RANKING_METRICS: readonly LeaderboardMetric[] = [
  'UNITY','TREASURY','MINISTER','CHILD','REIGN','FOREIGN','ENDLESS','MERIT','CHALLENGE'
];

export interface RankingRecord {
  dynastyId: string;
  mode: 'standard' | 'challenge';
  campaignRulesVersion: number | null;
  dynastyYears: number;
  challengePoints: number;
  firstUnification?: { value: number; at?: number | null } | null;
  treasury: { value: number; at?: number | null };
  minister: { value: number; at?: number | null };
  child: { value: number; at?: number | null };
  reign: { value: number; at?: number | null };
  foreign: { countries: unknown[]; stages: unknown[]; at?: number | null };
  endless: { value: number; at?: number | null };
  merit: { total: number; at?: number | null };
  challengeResult: { score: number; at?: number | null };
}

export function rankingValue(record: RankingRecord, metric: LeaderboardMetric): number {
  if (metric === 'UNITY') return Number(record.firstUnification?.value || 0);
  if (metric === 'TREASURY') return Number(record.treasury.value || 0);
  if (metric === 'MINISTER') return Number(record.minister.value || 0);
  if (metric === 'CHILD') return Number(record.child.value || 0);
  if (metric === 'REIGN') return Number(record.reign.value || 0);
  if (metric === 'FOREIGN') return record.foreign.countries.length;
  if (metric === 'ENDLESS') return Number(record.endless.value || 0);
  if (metric === 'MERIT') return Number(record.merit.total || 0);
  return Number(record.challengeResult.score || 0);
}

export function rankingTieValue(record: RankingRecord, metric: LeaderboardMetric): number {
  return metric === 'FOREIGN' ? record.foreign.stages.length : 0;
}

export function rankingAchievedAt(record: RankingRecord, metric: LeaderboardMetric): number {
  const source = metric === 'UNITY' ? record.firstUnification : metric === 'TREASURY' ? record.treasury :
    metric === 'MINISTER' ? record.minister : metric === 'CHILD' ? record.child : metric === 'REIGN' ? record.reign :
    metric === 'FOREIGN' ? record.foreign : metric === 'ENDLESS' ? record.endless : metric === 'MERIT' ? record.merit : record.challengeResult;
  return Number(source?.at || Number.MAX_SAFE_INTEGER);
}

export function compareRankingRecords(left: RankingRecord, right: RankingRecord, metric: LeaderboardMetric): number {
  const primary = rankingValue(left, metric) - rankingValue(right, metric);
  if (primary) return metric === 'UNITY' ? primary : -primary;
  const tie = rankingTieValue(right, metric) - rankingTieValue(left, metric);
  if (tie) return tie;
  return rankingAchievedAt(left, metric) - rankingAchievedAt(right, metric) || left.dynastyId.localeCompare(right.dynastyId);
}

export function isCurrentCampaignEligible(record: RankingRecord, metric: LeaderboardMetric): boolean {
  return record.campaignRulesVersion === CAMPAIGN_RULES_VERSION &&
    (rankingValue(record, metric) > 0 || metric === 'FOREIGN' && record.foreign.stages.length > 0) &&
    !(metric === 'CHALLENGE' && record.mode !== 'challenge');
}

const roundTenth = (value: number) => Math.round(value * 10) / 10;
export function calculateChallengeScore(input: {
  totalStages: 10 | 25; progress: number; dynastyYears: number; treasury: number;
  population: number; army: number; stability: number; tech: number;
  firstUnification: boolean; foreignCountries: number; challengePoints: number;
}) {
  const progress = Math.min(input.totalStages, Math.max(0, Math.floor(input.progress)));
  const progressScore = roundTenth(progress / input.totalStages * 100);
  const survival = roundTenth(Math.min(input.dynastyYears, 10) * 2 + Math.min(Math.max(input.dynastyYears - 10, 0), 20));
  const treasuryScore = roundTenth(input.treasury <= 1000 ? 0 : Math.min(15, Math.log(input.treasury / 1000) / Math.log(20) * 15));
  const populationScore = roundTenth(Math.max(0, Math.min(15, (input.population - 3000) / 3000 * 15)));
  const armyScore = roundTenth(Math.max(0, Math.min(15, (input.army - 50) / 250 * 15)));
  const governanceScore = roundTenth(Math.max(0, (Math.min(100, input.stability) - 70) / 30 * 10) + Math.min(17, input.tech) / 17 * 5);
  const foreignScore = Math.min(100, input.foreignCountries * 10);
  const base = Math.min(320, Math.round((progressScore + survival + treasuryScore + populationScore + armyScore +
    governanceScore + (input.firstUnification ? 20 : 0) + foreignScore) * 10) / 10);
  const multiplier = 1 + input.challengePoints / 27;
  return { score: Math.min(640, Math.round(base * multiplier)), base, multiplier };
}
