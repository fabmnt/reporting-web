import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReturnType } from "convex/server";
import { useAction, useMutation, useQuery } from "convex/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { I18nProvider } from "@/lib/i18n/context";

import { ReportRunner } from "./ReportPanel";

vi.mock("convex/react", () => ({
  useQuery: vi.fn(),
  useAction: vi.fn(),
  useMutation: vi.fn(),
}));

const useQueryMock = useQuery as unknown as Mock;
const useActionMock = useAction as unknown as Mock;
const useMutationMock = useMutation as unknown as Mock;

// `api` is a proxy, so every property access returns a new object. Compare by
// function name instead of by reference.
type AnyFunctionReference = Parameters<typeof getFunctionName>[0];
function nameOf(reference: AnyFunctionReference): string {
  return getFunctionName(reference);
}

const ASSIGNMENT_QUERY = nameOf(api.googleSheets.listAssignedReportClinics);
const GROUPS_QUERY = nameOf(api.reportGroups.list);
const TYPES_QUERY = nameOf(api.reportTypes.listRunnable);
const RUN_ACTION = nameOf(api.reports.runSheetReport);
const START_RUN_MUTATION = nameOf(api.reportRuns.startReportRun);
const ABANDON_RUN_MUTATION = nameOf(api.reportRuns.abandonReportRun);

// Two clients, so a group can cover one of them and leave the other out.
const ASSIGNMENT = {
  clinics: [
    { clinicId: "clinic-1", clientId: "client-1", name: "Downtown", clientName: "Smilist" },
    { clinicId: "clinic-2", clientId: "client-2", name: "Uptown", clientName: "Mortenson" },
  ],
};
let assignment: {
  clinics: Array<(typeof ASSIGNMENT.clinics)[number] & { cacheVersion?: string }>;
} = ASSIGNMENT;

type GroupsPayload = FunctionReturnType<typeof api.reportGroups.list>;

const NO_GROUPS: GroupsPayload = { groups: [] };

// The groups the run form holds. A test that ticks one replaces this before
// the form is rendered.
let groups: GroupsPayload = NO_GROUPS;

const REPORT_TYPES = {
  types: [
    {
      reportTypeId: "type-builtin",
      owner: "builtin",
      name: "Pending audit",
      description: "Rows waiting for QA review before upload.",
      buckets: [{ key: "audit", label: "Pending audit" }],
      conditions: { buckets: [] },
      usesVerificationFilter: true,
    },
    {
      reportTypeId: "type-1",
      owner: "mine",
      name: "Late verifications",
      description: "My own row rules.",
      buckets: [{ key: "b1", label: "Group 1" }],
      conditions: { buckets: [] },
      usesVerificationFilter: false,
    },
  ],
};

// A pending-audit run: it has audit rows but no rows for any other report type.
// Switching the report type after the run would therefore show "No matching
// rows" if the view read live control state.
// Sheet columns of the fixture: leading data columns plus the fixed execution
// (L) and message (M) columns at 11 and 12, like the clinic sheets.
const FIXTURE_HEADERS = [
  "Name",
  "Phone",
  "Email",
  "DOB",
  "Plan",
  "Provider",
  "City",
  "State",
  "Notes",
  "Extra",
  "Tag",
  "Execution",
  "Message",
];

function auditRow(name: string, execution: string): string[] {
  const values = Array.from({ length: FIXTURE_HEADERS.length }, () => "");
  values[0] = name;
  values[11] = execution;
  return values;
}

const PENDING_AUDIT_RUN = {
  reportRunId: "run-1",
  assignedClinicCount: 1,
  cancelled: false,
  sheets: [
    {
      clinicId: "clinic-1",
      clinicName: "Downtown",
      googleSheetId: "sheet-1",
      tabTitle: "2026-09-10",
      headers: FIXTURE_HEADERS,
      bucketRows: [
        {
          bucketKey: "audit",
          label: "Pending audit",
          // Column L (11), the one the pending audit rule reads.
          filterColumns: [11],
          rows: [
            { rowNumber: 2, values: auditRow("Ana", "DONE") },
            { rowNumber: 3, values: auditRow("Luis", "CHECK") },
          ],
        },
      ],
      error: null,
    },
  ],
};

const runReport = vi.fn();
const startRun = vi.fn();
const abandonRun = vi.fn();

function renderRunner() {
  return render(
    <I18nProvider>
      <ReportRunner />
    </I18nProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  groups = NO_GROUPS;
  assignment = ASSIGNMENT;
  useQueryMock.mockImplementation((reference: AnyFunctionReference) => {
    const name = nameOf(reference);
    if (name === ASSIGNMENT_QUERY) return assignment;
    if (name === GROUPS_QUERY) return groups;
    if (name === TYPES_QUERY) return REPORT_TYPES;
    return undefined;
  });
  useActionMock.mockImplementation((reference: AnyFunctionReference) =>
    nameOf(reference) === RUN_ACTION ? runReport : vi.fn()
  );
  startRun.mockResolvedValue({ reportRunId: "run-1" });
  abandonRun.mockResolvedValue({ abandoned: false });
  useMutationMock.mockImplementation((reference: AnyFunctionReference) => {
    const name = nameOf(reference);
    if (name === START_RUN_MUTATION) return startRun;
    if (name === ABANDON_RUN_MUTATION) return abandonRun;
    return vi.fn();
  });
});

describe("ReportRunner", () => {
  it("runs again when a clinic's report configuration changes", async () => {
    const user = userEvent.setup();
    runReport.mockResolvedValue(PENDING_AUDIT_RUN);
    assignment = {
      clinics: ASSIGNMENT.clinics.map((clinic) => ({ ...clinic, cacheVersion: "old" })),
    };
    const view = renderRunner();
    await user.click(screen.getByRole("button", { name: "Run report" }));
    await screen.findByText("'2', '3'");
    assignment = {
      clinics: ASSIGNMENT.clinics.map((clinic) => ({ ...clinic, cacheVersion: "new" })),
    };
    view.rerender(
      <I18nProvider>
        <ReportRunner />
      </I18nProvider>
    );
    await user.click(screen.getByRole("button", { name: "Run report" }));
    await waitFor(() => expect(runReport).toHaveBeenCalledTimes(2));
  });
  it("reuses a complete report, expires it, and allows a fresh read", async () => {
    const user = userEvent.setup();
    const now = vi.spyOn(Date, "now");
    const initial = Date.now();
    now.mockReturnValue(initial);
    runReport.mockResolvedValue(PENDING_AUDIT_RUN);
    renderRunner();

    await user.click(screen.getByRole("button", { name: "Run report" }));
    await screen.findByText("'2', '3'");
    await user.click(screen.getByRole("button", { name: "Run report" }));
    expect(runReport).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Read fresh data" }));
    await waitFor(() => expect(runReport).toHaveBeenCalledTimes(2));
    expect(runReport).toHaveBeenLastCalledWith(expect.objectContaining({ fresh: true }));
    await screen.findByText("'2', '3'");
    now.mockReturnValue(initial + 60_001);
    await user.click(screen.getByRole("button", { name: "Run report" }));
    await waitFor(() => expect(runReport).toHaveBeenCalledTimes(3));
    now.mockRestore();
  });

  it.each([
    { ...PENDING_AUDIT_RUN, cancelled: true },
    {
      ...PENDING_AUDIT_RUN,
      sheets: [{ ...PENDING_AUDIT_RUN.sheets[0], error: { code: "SHEET_RATE_LIMITED" } }],
    },
  ])("does not reuse cancelled or failed report results", async (result) => {
    const user = userEvent.setup();
    runReport.mockResolvedValue(result);
    renderRunner();
    await user.click(screen.getByRole("button", { name: "Run report" }));
    await waitFor(() => expect(runReport).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Run report" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Run report" }));
    await waitFor(() => expect(runReport).toHaveBeenCalledTimes(2));
  });
  it("keeps a finished run's own parameters when the controls change afterward", async () => {
    const user = userEvent.setup();
    runReport.mockResolvedValue(PENDING_AUDIT_RUN);
    renderRunner();

    await user.click(screen.getByRole("button", { name: "Run report" }));

    // The overview list and the cell that picked the row stand in for the run
    // here: a single group carries no heading of its own. The overview and the
    // results both count the run, so the total renders twice.
    const runRows = () => screen.getAllByRole("cell", { name: "DONE" });

    expect(await screen.findByText("'2', '3'")).toBeVisible();
    expect(screen.getAllByText("2 rows")).toHaveLength(2);
    // The overview counts the clinic that came back with rows, not just its rows.
    expect(screen.getByText("1 clinic with results")).toBeVisible();
    expect(runRows()).toHaveLength(1);

    // Switch the report type without running again.
    await user.click(screen.getByRole("combobox", { name: "Report type" }));
    await user.click(await screen.findByRole("option", { name: "Late verifications" }));

    // The finished run still renders as it ran, not as the new control value.
    expect(screen.getByText("'2', '3'")).toBeVisible();
    expect(screen.getAllByText("2 rows")).toHaveLength(2);
    expect(runRows()).toHaveLength(1);
    expect(screen.queryByText("No matching rows.")).not.toBeInTheDocument();
    expect(runReport).toHaveBeenCalledTimes(1);
  });

  it("shows the columns the conditions read even when they sit past the leading ones", async () => {
    const user = userEvent.setup();
    runReport.mockResolvedValue(PENDING_AUDIT_RUN);
    renderRunner();

    await user.click(screen.getByRole("button", { name: "Run report" }));

    // Column L is outside the leading columns but decided the bucket, so it
    // shows with its header and cells.
    expect(await screen.findByRole("columnheader", { name: "Execution" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "DONE" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "CHECK" })).toBeVisible();

    // A column that is neither leading nor read by the conditions stays out.
    expect(screen.queryByRole("columnheader", { name: "Message" })).not.toBeInTheDocument();
  });

  it("shows form and results skeletons while clinics are loading", () => {
    useQueryMock.mockReturnValue(undefined);
    renderRunner();

    expect(screen.getByLabelText("Loading report page")).toBeInTheDocument();
    expect(screen.getByLabelText("Loading report settings")).toBeInTheDocument();
    expect(screen.getByLabelText("Loading results")).toBeInTheDocument();
  });

  it("shows the placeholder until a run completes", async () => {
    renderRunner();

    expect(screen.getByText("No results yet")).toBeInTheDocument();
    expect(runReport).not.toHaveBeenCalled();
  });

  it("reads the clinics of the ticked group and no other", async () => {
    const user = userEvent.setup();
    groups = {
      groups: [
        {
          groupId: "group-1" as Id<"reportGroups">,
          name: "Mortenson batch",
          clientIds: ["client-2" as Id<"clients">],
          clinicIds: [],
        },
      ],
    };
    runReport.mockResolvedValue(PENDING_AUDIT_RUN);
    renderRunner();

    // The groups and the clinics sit in tabs of their own.
    expect(screen.queryByRole("checkbox", { name: /^Downtown/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Clinics" }));

    // Every assigned clinic is covered while no group is ticked.
    expect(screen.getByRole("checkbox", { name: /^Downtown/ })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /^Uptown/ })).toBeVisible();

    await user.click(screen.getByRole("tab", { name: "Report groups" }));
    await user.click(screen.getByRole("checkbox", { name: /Mortenson batch/ }));

    // The group stands for the one client, so the clinic of the other client
    // leaves the list and the run is asked for the group's clinic alone.
    await user.click(screen.getByRole("tab", { name: "Clinics" }));
    expect(screen.queryByRole("checkbox", { name: /^Downtown/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Run report" }));

    await waitFor(() =>
      expect(runReport).toHaveBeenCalledWith(expect.objectContaining({ clinicIds: ["clinic-2"] }))
    );
  });

  it("shows the one-minute cache note below all report content", async () => {
    const user = userEvent.setup();
    runReport.mockResolvedValue({
      ...PENDING_AUDIT_RUN,
      inactiveCarriers: [
        {
          clinicId: "clinic-1" as Id<"clinics">,
          clinicName: "Downtown",
          bots: [{ name: "MetLife", status: "inactive" }],
        },
      ],
    });
    renderRunner();

    await user.click(screen.getByRole("button", { name: "Run report" }));

    const note = await screen.findByText(/Tab lists may be one minute old/);
    const inactiveCarriersHeading = screen.getByText("Carriers not active");
    expect(
      Boolean(
        inactiveCarriersHeading.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true);
  });
});
