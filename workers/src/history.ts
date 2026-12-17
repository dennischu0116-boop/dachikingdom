import type { LeaderboardMetric } from './types';
import { DYNASTY_RANKING_RULES_VERSION } from './ranking-contract';

export type HistoricalSource = 'gas_legacy' | 'gas_dynasty' | 'firestore_legacy' | 'firestore_dynasty';
export interface HistoricalCandidate {
  source: HistoricalSource;
  sourceRecordId: string;
  dynastyKey: string;
  metric: LeaderboardMetric;
  rulesVersion: string;
  value: number;
  tieValue?: number;
  achievedAt: number;
}

export interface HistoricalPeak extends HistoricalCandidate {
  verificationStatus: 'historical';
  provenance: HistoricalSource[];
}

function isBetter(left: HistoricalCandidate, right: HistoricalCandidate): boolean {
  if (left.value !== right.value) return left.metric === 'UNITY' ? left.value < right.value : left.value > right.value;
  // GAS 只在 FOREIGN 以已完成關卡數作第二排序；其他八項不可套用通用 tieValue。
  if (left.metric === 'FOREIGN' && Number(left.tieValue || 0) !== Number(right.tieValue || 0)) return Number(left.tieValue || 0) > Number(right.tieValue || 0);
  if (left.achievedAt !== right.achievedAt) return left.achievedAt < right.achievedAt;
  return `${left.source}:${left.sourceRecordId}` < `${right.source}:${right.sourceRecordId}`;
}

export const CURRENT_HISTORY_RULES_VERSION = DYNASTY_RANKING_RULES_VERSION;

export function mergeHistoricalPeaks(candidates: HistoricalCandidate[]): HistoricalPeak[] {
  const bySource = new Map<string, HistoricalCandidate>();
  for (const candidate of candidates) {
    const sourceKey = `${candidate.source}\0${candidate.sourceRecordId}\0${candidate.metric}\0${candidate.rulesVersion}`;
    if (!bySource.has(sourceKey)) bySource.set(sourceKey, candidate);
  }
  const peaks = new Map<string, HistoricalPeak>();
  for (const candidate of bySource.values()) {
    const key = `${candidate.dynastyKey}\0${candidate.metric}\0${candidate.rulesVersion}`;
    const current = peaks.get(key);
    const provenance = [...new Set([...(current?.provenance || []), candidate.source])];
    if (!current || isBetter(candidate, current)) peaks.set(key, { ...candidate, verificationStatus: 'historical', provenance });
    else current.provenance = provenance;
  }
  return [...peaks.values()].sort((a, b) => a.dynastyKey.localeCompare(b.dynastyKey) || a.metric.localeCompare(b.metric));
}
