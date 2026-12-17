import { render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { I18nProvider } from "@/lib/i18n/context";

import { AppHeader, type CurrentAccount } from "./AppHeader";
import { NavigationContext } from "./navigation";

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signOut: vi.fn() }),
}));

vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
}));

const ACCOUNT: CurrentAccount = {
  profileId: "staff_1" as CurrentAccount["profileId"],
  userId: "user_1" as CurrentAccount["userId"],
  displayName: "Ada Lovelace",
  username: "ada",
  role: "admin",
  status: "active",
  language: "en",
};

function renderHeader() {
  return render(
    <I18nProvider>
      <NavigationContext.Provider value={{ path: "/", navigate: vi.fn() }}>
        <AppHeader account={ACCOUNT} />
      </NavigationContext.Provider>
    </I18nProvider>
  );
}

beforeAll(() => {
  // jsdom does not implement scrollIntoView, which AppHeaderNav calls on mount.
  Element.prototype.scrollIntoView ??= vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.season;
});

describe("AppHeader", () => {
  it("shows only Reporting Web without logo or holiday badge and renders the garland in season", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0));

    renderHeader();

    expect(screen.getByRole("link", { name: "Reporting Web" })).toBeVisible();
    expect(screen.queryByText("R")).not.toBeInTheDocument();
    expect(screen.queryByText(/navidad|christmas/i)).not.toBeInTheDocument();
    expect(screen.getByTestId("christmas-garland-header")).toBeInTheDocument();
  });

  it("hides the holiday garland starting January 5", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 5, 0, 0, 0));

    renderHeader();

    expect(screen.getByRole("link", { name: "Reporting Web" })).toBeVisible();
    expect(screen.queryByTestId("christmas-garland-header")).not.toBeInTheDocument();
  });
});
