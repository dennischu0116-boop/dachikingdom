import { ApiError } from './http';

type Bucket = { count: number; resetAt: number; touchedAt: number };

export class BoundedRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  constructor(private readonly maximumEntries = 2048, private readonly windowMs = 60_000) {}

  consume(key: string, limit: number, now = Date.now()): void {
    for (const [candidate, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(candidate);
    }
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= this.maximumEntries) {
        let oldestKey = '', oldest = Infinity;
        for (const [candidate, value] of this.buckets) {
          if (value.touchedAt < oldest) { oldest = value.touchedAt; oldestKey = candidate; }
        }
        if (oldestKey) this.buckets.delete(oldestKey);
      }
      bucket = { count: 0, resetAt: now + this.windowMs, touchedAt: now };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1; bucket.touchedAt = now;
    if (bucket.count > limit) throw new ApiError(429, 'RATE_LIMITED', '公開 API 請求過於頻繁');
  }

  get size(): number { return this.buckets.size; }
}

export function publicRateKey(request: Request, environment: string): string {
  const address = request.headers.get('cf-connecting-ip') || 'unknown';
  const bounded = /^[0-9a-fA-F:.]{3,64}$/.test(address) ? address : 'unknown';
  return `${environment}:${bounded}`;
}
