import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChristmasGarland } from "./ChristmasGarland";
import { ChristmasSnowfall } from "./ChristmasSnowfall";

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.season;
});

describe("Christmas seasonal components", () => {
  it("renders garland and snowfall during the Christmas window", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 10, 0, 0));

    render(
      <>
        <ChristmasGarland variant="header" />
        <ChristmasGarland variant="card" />
        <ChristmasSnowfall />
      </>
    );

    expect(document.documentElement.dataset.season).toBe("christmas");
    expect(screen.getByTestId("christmas-garland-header")).toBeInTheDocument();
    expect(screen.getByTestId("christmas-garland-card")).toBeInTheDocument();
    expect(screen.getByTestId("christmas-snowfall")).toBeInTheDocument();
  });

  it("renders nothing and clears the season attribute starting January 5", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 5, 0, 0, 0));

    render(
      <>
        <ChristmasGarland variant="header" />
        <ChristmasSnowfall />
      </>
    );

    expect(document.documentElement.dataset.season).toBeUndefined();
    expect(screen.queryByTestId("christmas-garland-header")).not.toBeInTheDocument();
    expect(screen.queryByTestId("christmas-snowfall")).not.toBeInTheDocument();
  });

  it("disables itself automatically when the clock crosses into January 5", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 4, 23, 59, 50));

    render(
      <>
        <ChristmasGarland variant="header" />
        <ChristmasSnowfall />
      </>
    );

    expect(document.documentElement.dataset.season).toBe("christmas");
    expect(screen.getByTestId("christmas-garland-header")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(11_000);
    });

    expect(document.documentElement.dataset.season).toBeUndefined();
    expect(screen.queryByTestId("christmas-garland-header")).not.toBeInTheDocument();
    expect(screen.queryByTestId("christmas-snowfall")).not.toBeInTheDocument();
  });
});
