export const MAX_CLIENTS = 500;
export const MAX_CONNECTIONS_PER_IP = 10;
export const MAX_ROOMS_PER_IP = 3;

export const MESSAGE_BURST = 40;
export const MESSAGE_REFILL_PER_SEC = 8;

export const HEARTBEAT_INTERVAL_MS = 30_000;
export const UNSEATED_IDLE_MS = 5 * 60_000;

export const JOIN_FAILURE_LIMIT = 10;
export const JOIN_FAILURE_WINDOW_MS = 60_000;

export interface TokenBucket {
  tokens: number;
  updatedAt: number;
}

export function takeToken(bucket: TokenBucket, now: number): boolean {
  const elapsed = Math.max(0, now - bucket.updatedAt) / 1000;
  bucket.tokens = Math.min(MESSAGE_BURST, bucket.tokens + elapsed * MESSAGE_REFILL_PER_SEC);
  bucket.updatedAt = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

export interface FailureWindow {
  count: number;
  resetAt: number;
}

export function joinBlocked(record: FailureWindow | undefined, now: number): boolean {
  return Boolean(record && now < record.resetAt && record.count >= JOIN_FAILURE_LIMIT);
}

export function recordJoinFailure(
  failures: Map<string, FailureWindow>,
  key: string,
  now: number
): void {
  const record = failures.get(key);
  if (!record || now >= record.resetAt) {
    failures.set(key, { count: 1, resetAt: now + JOIN_FAILURE_WINDOW_MS });
    return;
  }
  record.count += 1;
}

export function pruneFailures(
  failures: Map<string, FailureWindow>,
  now: number
): void {
  for (const [key, record] of failures) {
    if (now >= record.resetAt) failures.delete(key);
  }
}
