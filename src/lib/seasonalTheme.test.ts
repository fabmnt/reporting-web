import { afterEach, describe, expect, it } from "vitest";

import {
  applySeasonalTheme,
  CHRISTMAS_SEASON,
  getActiveSeason,
  isChristmasSeason,
  msUntilNextLocalMidnight,
} from "./seasonalTheme";

afterEach(() => {
  delete document.documentElement.dataset.season;
});

describe("seasonalTheme", () => {
  it("activates throughout December and through January 4", () => {
    expect(isChristmasSeason(new Date(2026, 11, 1, 0, 0, 0))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 17, 12, 0, 0))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 25, 9, 30, 0))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 31, 23, 59, 59))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 1, 0, 0, 0))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 4, 23, 59, 59))).toBe(true);
  });

  it("turns off automatically on January 5 and stays off until December", () => {
    expect(isChristmasSeason(new Date(2027, 0, 5, 0, 0, 0))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 0, 6, 10, 0, 0))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 5, 15, 12, 0, 0))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 10, 30, 23, 59, 59))).toBe(false);
  });

  it("maps the active season and updates the document dataset", () => {
    expect(getActiveSeason(new Date(2026, 11, 20))).toBe(CHRISTMAS_SEASON);
    expect(applySeasonalTheme(new Date(2026, 11, 20))).toBe(CHRISTMAS_SEASON);
    expect(document.documentElement.dataset.season).toBe(CHRISTMAS_SEASON);

    expect(getActiveSeason(new Date(2027, 0, 5))).toBeNull();
    expect(applySeasonalTheme(new Date(2027, 0, 5))).toBeNull();
    expect(document.documentElement.dataset.season).toBeUndefined();
  });

  it("computes milliseconds until the next local midnight", () => {
    const ms = msUntilNextLocalMidnight(new Date(2027, 0, 4, 23, 59, 50));
    expect(ms).toBe(10_100);
  });
});
