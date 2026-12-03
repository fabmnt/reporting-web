import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { Id } from "../../../convex/_generated/dataModel";
import type { ReportSheetError } from "../../../convex/model/appErrors";
import { I18nProvider } from "@/lib/i18n/context";

import {
  OverviewCard,
  ResultsCard,
  UnmatchedCarrierRowsCard,
  type ReportResult,
  type SheetResult,
} from "./ReportResults";

// Headers of the fixture, and one row of it: enough to name a row and read a
// cell back after a tab switch.
const HEADERS = ["Name", "Carrier", "City"];

function sheetRow(rowNumber: number, name: string, city: string) {
  return { rowNumber, values: [name, "ACME", city] };
}

function sheet(
  clinicId: string,
  clinicName: string,
  tabTitle: string,
  rows: Array<{ rowNumber: number; values: string[] }>
): SheetResult {
  return {
    clinicId: clinicId as Id<"clinics">,
    clinicName,
    googleSheetId: `sheet-${clinicId}-${tabTitle}`,
    tabTitle,
    headers: HEADERS,
    // A single group carries no heading of its own, which leaves these tests
    // reading the rows rather than the groups.
    bucketRows: [{ bucketKey: "b1", label: "Group 1", rows, filterColumns: [2] }],
    error: null,
  };
}

function failedSheet(
  clinicId: string,
  clinicName: string,
  tabTitle: string,
  error: ReportSheetError
): SheetResult {
  return { ...sheet(clinicId, clinicName, tabTitle, []), error };
}

function run(sheets: SheetResult[]): ReportResult {
  return {
    reportRunId: null,
    assignedClinicCount: sheets.length,
    cancelled: false,
    sheets,
  };
}

function renderResults(result: ReportResult) {
  return render(
    <I18nProvider>
      <ResultsCard result={result} />
    </I18nProvider>
  );
}

describe("ResultsCard", () => {
  it("names each clinic tab after the clinic and the rows it holds", () => {
    renderResults(
      run([
        sheet("clinic-1", "Abilene", "2026-09-29", [sheetRow(3, "Ana", "Austin")]),
        sheet("clinic-2", "Uptown", "2026-09-11", []),
      ])
    );

    expect(screen.getByRole("tab", { name: "Abilene 1" })).toBeVisible();
    // A clinic whose sheets read nothing has no tab of its own.
    expect(screen.queryByRole("tab", { name: /Uptown/ })).not.toBeInTheDocument();
  });

  it("leaves out the sheets of a clinic that read no rows", () => {
    renderResults(
      run([
        sheet("clinic-1", "Abilene", "2026-09-29", [sheetRow(3, "Ana", "Austin")]),
        sheet("clinic-1", "Abilene", "2026-09-28", []),
      ])
    );

    expect(screen.getByText("2026-09-29")).toBeVisible();
    expect(screen.queryByText("2026-09-28")).not.toBeInTheDocument();
    expect(screen.queryByText("No matching rows.")).not.toBeInTheDocument();
  });

  it("keeps the tab of a clinic whose sheet failed", async () => {
    const user = userEvent.setup();
    renderResults(
      run([
        sheet("clinic-1", "Abilene", "2026-09-29", [sheetRow(3, "Ana", "Austin")]),
        failedSheet("clinic-2", "Uptown", "2026-09-11", { code: "SHEET_NO_CARRIER_BOTS" }),
      ])
    );

    // A failed read has no rows to show, but the error is what the operator
    // came for, so the clinic keeps its tab and its error stays readable.
    const tab = screen.getByRole("tab", { name: /Uptown/ });
    expect(tab).toBeVisible();

    await user.click(tab);

    expect(await screen.findByText("Sheet error")).toBeVisible();
    expect(screen.getByText("This clinic has no carrier bot the report can run.")).toBeVisible();
  });

  it("shows another clinic's rows when its tab is picked", async () => {
    const user = userEvent.setup();
    renderResults(
      run([
        sheet("clinic-1", "Abilene", "2026-09-29", [sheetRow(3, "Ana", "Austin")]),
        sheet("clinic-2", "Uptown", "2026-09-11", [sheetRow(4, "Luis", "Dallas")]),
      ])
    );

    // The first tab opens, and the other clinic's rows stay out of the way.
    expect(screen.getByRole("cell", { name: "Austin" })).toBeVisible();
    expect(screen.queryByRole("cell", { name: "Dallas" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Uptown 1" }));

    expect(await screen.findByRole("cell", { name: "Dallas" })).toBeVisible();
    expect(screen.queryByRole("cell", { name: "Austin" })).not.toBeInTheDocument();
  });

  it("answers with a sentence when no clinic kept a row", () => {
    // Every clinic was read and every row of them was dropped by a filter, so
    // no tab is left: the rows that no bot could take are on their own card.
    renderResults(run([sheet("clinic-1", "Abilene", "2026-09-29", [])]));

    expect(screen.getByText("No matching rows.")).toBeVisible();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("names the refused key of a sheet that fell back, not a missing share", () => {
    renderResults(
      run([
        {
          ...sheet("clinic-1", "Abilene", "2026-09-29", [sheetRow(3, "Ana", "Austin")]),
          credential: { kind: "oauth" },
          fallback: { account: "reader@example.com", reason: "keyRefused" },
        },
      ])
    );

    // Sharing the sheet does not fix a key Google will not sign with, so the
    // sheet asks for the key instead, and the alert alone says which account read
    // the sheets.
    expect(
      screen.getByText(/Google turned the key of the service account reader@example.com down/)
    ).toBeVisible();
    expect(screen.queryByText(/Share the sheet with that address/)).not.toBeInTheDocument();
    expect(screen.queryByText("Read with the app's Google account")).not.toBeInTheDocument();
  });

  it("lists a clinic that fell back and read no row in the dialog of empty sheets", async () => {
    const user = userEvent.setup();
    renderResults(
      run([
        {
          ...sheet("clinic-1", "Abilene", "2026-09-29", []),
          credential: { kind: "oauth" },
          fallback: { account: "reader@example.com", reason: "denied" },
        },
      ])
    );

    // The clinic has no row to show, so it has no tab, but which account read
    // it is what tells the operator that a link Google turned down is behind the
    // empty result, so the dialog of empty sheets carries it.
    expect(screen.queryByRole("tab", { name: /Abilene/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/could not read this sheet/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "1 sheet without rows" }));

    expect(await screen.findByText("Abilene")).toBeVisible();
    expect(screen.getByText(/could not read this sheet/)).toBeVisible();
  });

  it("counts the sheets without rows on a button and lists them in a dialog", async () => {
    const user = userEvent.setup();
    renderResults(
      run([
        sheet("clinic-1", "Abilene", "2026-09-29", [sheetRow(3, "Ana", "Austin")]),
        sheet("clinic-1", "Abilene", "2026-09-28", []),
        sheet("clinic-2", "Uptown", "2026-09-11", []),
        failedSheet("clinic-3", "Midtown", "2026-09-10", { code: "SHEET_NO_CARRIER_BOTS" }),
      ])
    );

    // A failed sheet keeps its place in the results, so only the two sheets
    // that read nothing are counted.
    await user.click(screen.getByRole("button", { name: "2 sheets without rows" }));

    expect(await screen.findByText("2026-09-28")).toBeVisible();
    expect(screen.getByText("Uptown")).toBeVisible();
    expect(screen.queryByText("2026-09-10")).not.toBeInTheDocument();
  });

  it("shows no button when every sheet read rows", () => {
    renderResults(
      run([sheet("clinic-1", "Abilene", "2026-09-29", [sheetRow(3, "Ana", "Austin")])])
    );

    expect(screen.queryByRole("button", { name: /without rows/ })).not.toBeInTheDocument();
  });

  it("names the reader of each sheet of a clinic that two accounts read", () => {
    renderResults(
      run([
        {
          ...sheet("clinic-1", "Abilene", "2026-09-29", [sheetRow(3, "Ana", "Austin")]),
          credential: {
            kind: "serviceAccount",
            serviceAccountId: "account-1" as Id<"googleServiceAccounts">,
            email: "reader@example.com",
          },
        },
        {
          ...sheet("clinic-1", "Abilene", "2026-09-28", [sheetRow(5, "Luis", "Dallas")]),
          credential: { kind: "oauth" },
          fallback: { account: "reader@example.com", reason: "denied" },
        },
      ])
    );

    // The alert says what was refused and not which rows it cost, so both readers
    // stay named: the rows read as linked and the ones the refusal cost.
    expect(screen.getByText("Read with the service account reader@example.com")).toBeVisible();
    expect(screen.getByText("Read with the app's Google account")).toBeVisible();
  });
});

describe("UnmatchedCarrierRowsCard", () => {
  it("groups the rows without a matching bot by their carrier cell", () => {
    render(
      <I18nProvider>
        <UnmatchedCarrierRowsCard
          rows={[
            {
              clinicId: "clinic-1" as Id<"clinics">,
              clinicName: "Abilene",
              tabTitle: "2026-09-29",
              rows: [
                { rowNumber: 7, carrier: "" },
                { rowNumber: 4, carrier: "United Concordia" },
                { rowNumber: 5, carrier: "MetLife" },
                { rowNumber: 9, carrier: "United Concordia" },
              ],
            },
          ]}
        />
      </I18nProvider>
    );

    expect(screen.getByRole("columnheader", { name: "Carrier" })).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Rows" })).toBeVisible();
    // The groups read by carrier name and the rows of each group keep their
    // sheet order, both in the shape they are copied in.
    const rowCells = screen.getAllByRole("row").slice(1);
    expect(rowCells[0]).toHaveTextContent("MetLife'5'");
    expect(rowCells[1]).toHaveTextContent("United Concordia'4', '9'");
    // A row whose carrier cell is empty is the one case with nothing to name,
    // so it reads after every carrier that does.
    expect(rowCells[2]).toHaveTextContent("—'7'");
  });
});

describe("OverviewCard", () => {
  it("shows each sheet's row count right after its title", () => {
    render(
      <I18nProvider>
        <OverviewCard
          result={run([
            sheet("clinic-1", "Abilene", "2026-09-29", [
              sheetRow(3, "Ana", "Austin"),
              sheetRow(7, "Luis", "Dallas"),
            ]),
            sheet("clinic-1", "Abilene", "2026-09-28", [sheetRow(5, "Eva", "Waco")]),
          ])}
        />
      </I18nProvider>
    );

    const firstSheetHeading = screen.getByRole("heading", { level: 4, name: "2026-09-29" });
    expect(firstSheetHeading.nextElementSibling).toHaveTextContent("2");

    const secondSheetHeading = screen.getByRole("heading", { level: 4, name: "2026-09-28" });
    expect(secondSheetHeading.nextElementSibling).toHaveTextContent("1");
  });
});
