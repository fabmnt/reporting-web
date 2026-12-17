export const SEASON_ATTRIBUTE = "season";
export const CHRISTMAS_SEASON = "christmas";

// Active throughout December and January 1-4; turns off automatically on January 5.
export const CHRISTMAS_END_MONTH = 0; // January (0-indexed)
export const CHRISTMAS_END_DAY = 5;

export type SeasonalTheme = typeof CHRISTMAS_SEASON | null;

export function isChristmasSeason(now: Date = new Date()): boolean {
  const month = now.getMonth();
  const day = now.getDate();
  return month === 11 || (month === CHRISTMAS_END_MONTH && day < CHRISTMAS_END_DAY);
}

export function getActiveSeason(now: Date = new Date()): SeasonalTheme {
  return isChristmasSeason(now) ? CHRISTMAS_SEASON : null;
}

export function applySeasonalTheme(now: Date = new Date()): SeasonalTheme {
  const season = getActiveSeason(now);
  if (typeof document !== "undefined") {
    if (season) {
      document.documentElement.dataset[SEASON_ATTRIBUTE] = season;
    } else {
      delete document.documentElement.dataset[SEASON_ATTRIBUTE];
    }
  }
  return season;
}

export function msUntilNextLocalMidnight(now: Date = new Date()): number {
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1000, nextMidnight.getTime() - now.getTime() + 100);
}
