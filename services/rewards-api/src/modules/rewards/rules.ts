// Pure rules for steps -> daily points -> monthly status (T051, T052; T015 vectors).

export type RewardStatus = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

const MANILA_OFFSET_MS = 8 * 3600_000;

export function pointsForSteps(steps: number): number {
  if (steps >= 12000) return 30;
  if (steps >= 8000) return 20;
  if (steps >= 5000) return 10;
  return 0;
}

export function levelForPoints(points: number): RewardStatus {
  if (points >= 600) return 'Platinum';
  if (points >= 400) return 'Gold';
  if (points >= 200) return 'Silver';
  return 'Bronze';
}

export function nextLevelInfo(points: number): { nextLevel: RewardStatus | null; pointsToNextLevel: number | null } {
  if (points < 200) return { nextLevel: 'Silver', pointsToNextLevel: 200 - points };
  if (points < 400) return { nextLevel: 'Gold', pointsToNextLevel: 400 - points };
  if (points < 600) return { nextLevel: 'Platinum', pointsToNextLevel: 600 - points };
  return { nextLevel: null, pointsToNextLevel: null };
}

export function manilaTodayInfo(now = new Date()): { dayStr: string; period: string; dateUtc: Date } {
  const m = new Date(now.getTime() + MANILA_OFFSET_MS);
  const y = m.getUTCFullYear();
  const mo = String(m.getUTCMonth() + 1).padStart(2, '0');
  const d = String(m.getUTCDate()).padStart(2, '0');
  return {
    dayStr: `${y}-${mo}-${d}`,
    period: `${y}-${mo}`,
    dateUtc: new Date(Date.UTC(y, m.getUTCMonth(), m.getUTCDate())),
  };
}

export function parseDayDate(dayStr: string): Date {
  const [y, m, d] = dayStr.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}
