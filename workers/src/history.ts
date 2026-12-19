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

export interface HistoricalFixtureRecord {
  source: HistoricalSource;
  sourceRecordId: string;
  dynastyKey: string;
  rulesVersion: string;
  achievedAt: number;
  scores: Partial<Record<LeaderboardMetric, number | { value: number; tieValue?: number; achievedAt?: number }>>;
}

const HISTORICAL_SOURCES = new Set<HistoricalSource>([
  'gas_legacy', 'gas_dynasty', 'firestore_legacy', 'firestore_dynasty'
]);

/** Fixture/staging converter only. It never upgrades imported history to verified. */
export function convertHistoricalFixtures(records: HistoricalFixtureRecord[]): HistoricalCandidate[] {
  const candidates: HistoricalCandidate[] = [];
  for (const record of records) {
    if (!HISTORICAL_SOURCES.has(record.source) || !record.sourceRecordId || !record.dynastyKey ||
      !/^[A-Za-z0-9_.-]{1,32}$/.test(record.rulesVersion)) continue;
    for (const [rawMetric, rawScore] of Object.entries(record.scores || {})) {
      const metric = rawMetric as LeaderboardMetric;
      if (!['UNITY','TREASURY','MINISTER','CHILD','REIGN','FOREIGN','ENDLESS','MERIT','CHALLENGE'].includes(metric)) continue;
      const score = typeof rawScore === 'number' ? { value: rawScore } : rawScore;
      const value = Number(score?.value);
      const achievedAt = Number(score?.achievedAt ?? record.achievedAt);
      if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(achievedAt) || achievedAt <= 0) continue;
      candidates.push({ source: record.source, sourceRecordId: record.sourceRecordId,
        dynastyKey: record.dynastyKey, metric, rulesVersion: record.rulesVersion, value,
        tieValue: Number.isFinite(Number(score?.tieValue)) ? Number(score?.tieValue) : 0, achievedAt });
    }
  }
  return candidates;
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
