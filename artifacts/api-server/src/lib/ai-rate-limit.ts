const generationCounts = new Map<string, { count: number; resetAt: number }>();

export function checkAiRateLimit(engId: number, userId: number): boolean {
  const key = `${engId}:${userId}`;
  const now = Date.now();
  const entry = generationCounts.get(key);

  if (!entry || entry.resetAt < now) {
    generationCounts.set(key, { count: 1, resetAt: now + 60 * 60 * 1000 });
    return true;
  }

  if (entry.count >= 10) return false;

  entry.count++;
  return true;
}
