import { IconHistory, IconSearch } from "@tabler/icons-react";
import { createColumnHelper } from "@tanstack/react-table";

import type { TrialInSimulationList } from "@/shared/api/generated/simulations/commands";
import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { parseResultOfTrial } from "@/features/simulations/data-access/schemas-of-simulation";
import { formatDurationInSeconds } from "@/features/simulations/model/utilities-of-simulation";
import { DataTableOfRecords } from "@/shared/components/collections/data-table-of-records";
import { HeaderForSortableColumn } from "@/shared/components/collections/data-table/columns/header-for-sortable-column";
import { FiltersOfDataTable } from "@/shared/components/collections/data-table/controls/filters-of-data-table";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { SelectForDataTableFilter } from "@/shared/components/collections/data-table/controls/select-for-data-table-filter";
import { Feedback } from "@/shared/components/feedback/feedback";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Section } from "@/shared/components/layout/section";
import { Badge } from "@/shared/components/ui/badge";
import { EMPTY } from "@/shared/lib/utils";

const LABELS_OF_TRIAL_STATUS: Partial<Record<string, string>> = {
  cancelled: "Cancelled",
  completed: "Completed",
  failed: "Failed",
  pending: "Pending",
  running: "Running",
  skipped: "Skipped",
  truncated: "Truncated",
};

type VariantOfTrialStatusBadge = NonNullable<Parameters<typeof Badge>[0]["variant"]>;

const VARIANTS_OF_TRIAL_STATUS: Partial<Record<string, VariantOfTrialStatusBadge>> = {
  cancelled: "destructive",
  completed: "secondary",
  failed: "destructive",
  running: "default",
};

const BadgeForTrialStatus = ({ status }: { status: string }) => (
  <Badge variant={VARIANTS_OF_TRIAL_STATUS[status] ?? "outline"}>
    {LABELS_OF_TRIAL_STATUS[status] ?? status}
  </Badge>
);

const helperOfTrialColumns = createColumnHelper<FeaturesOfDataTable, TrialInSimulationList>();

const columnForNumber = helperOfTrialColumns.accessor((trial) => trial.number, {
  cell: ({ row }) => <span className="tabular-nums">{row.original.number.toLocaleString()}</span>,
  header: ({ column }) => (
    <HeaderForSortableColumn
      ariaLabel="Sort trials by number"
      direction={column.getIsSorted()}
      label="Trial"
      onToggle={() => {
        column.toggleSorting(column.getIsSorted() === "asc");
      }}
    />
  ),
  id: "number",
});

const columnForStatus = helperOfTrialColumns.accessor((trial) => trial.status, {
  cell: ({ row }) => <BadgeForTrialStatus status={row.original.status} />,
  header: ({ column }) => (
    <HeaderForSortableColumn
      ariaLabel="Sort trials by status"
      direction={column.getIsSorted()}
      label="Status"
      onToggle={() => {
        column.toggleSorting(column.getIsSorted() === "asc");
      }}
    />
  ),
  id: "status",
  sortFn: "text",
});

const columnForWinner = helperOfTrialColumns.accessor(
  (trial) => parseResultOfTrial(trial.resultJson ?? null)?.numberOfWinningPlayer ?? null,
  {
    cell: ({ row }) => {
      const numberOfWinningPlayer = parseResultOfTrial(
        row.original.resultJson ?? null,
      )?.numberOfWinningPlayer;
      return typeof numberOfWinningPlayer === "number" ? `Player ${numberOfWinningPlayer}` : "—";
    },
    header: "Winner",
    id: "winner",
  },
);

const columnForDuration = helperOfTrialColumns.accessor(
  (trial) => parseResultOfTrial(trial.resultJson ?? null)?.durationInMilliseconds ?? null,
  {
    cell: ({ row }) => {
      const result = parseResultOfTrial(row.original.resultJson ?? null);
      return (
        <span className="tabular-nums">
          {result ? formatDurationInSeconds(result.durationInMilliseconds) : "—"}
        </span>
      );
    },
    header: "Duration",
    id: "duration",
  },
);

const columnForDetails = helperOfTrialColumns.accessor(
  (trial) => {
    const result = parseResultOfTrial(trial.resultJson ?? null);
    return trial.messageOfFailure ?? result?.terminationReason ?? trial.terminationReason ?? "—";
  },
  {
    cell: ({ row }) => (
      <span className="whitespace-normal">
        {row.original.messageOfFailure ??
          parseResultOfTrial(row.original.resultJson ?? null)?.terminationReason ??
          row.original.terminationReason ??
          "—"}
      </span>
    ),
    enableSorting: false,
    header: "Details",
    id: "details",
  },
);

const columnForStatusFilter = helperOfTrialColumns.accessor((trial) => trial.status, {
  enableSorting: false,
  filterFn: (row, _idOfColumn, valueOfFilter) =>
    valueOfFilter === "all" || row.original.status === valueOfFilter,
  header: () => null,
  id: "filterForStatus",
});

const columnForSearch = helperOfTrialColumns.accessor(
  (trial) => {
    const result = parseResultOfTrial(trial.resultJson ?? null);
    return [
      trial.number,
      trial.status,
      result?.numberOfWinningPlayer === null || typeof result?.numberOfWinningPlayer === "undefined"
        ? null
        : `Player ${result.numberOfWinningPlayer}`,
      result?.durationInMilliseconds,
      trial.messageOfFailure,
      result?.terminationReason,
      trial.terminationReason,
    ]
      .filter((value) => value !== null && typeof value !== "undefined")
      .join(" ");
  },
  {
    enableSorting: false,
    filterFn: "includesString",
    header: () => null,
    id: "search",
  },
);

const COLUMNS_OF_TRIAL = helperOfTrialColumns.columns([
  columnForNumber,
  columnForStatus,
  columnForWinner,
  columnForDuration,
  columnForDetails,
  columnForStatusFilter,
  columnForSearch,
]);

const CLASS_OF_TRIAL_COLUMN: Readonly<Record<string, string>> = {
  details: "min-w-72 whitespace-normal",
  duration: "w-32 whitespace-nowrap text-right",
  number: "w-24 whitespace-nowrap",
  status: "w-32",
  winner: "w-36 whitespace-nowrap",
};

const OPTIONS_OF_TRIAL_STATUS_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All statuses", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Running", value: "running" },
  { label: "Completed", value: "completed" },
  { label: "Truncated", value: "truncated" },
  { label: "Failed", value: "failed" },
  { label: "Cancelled", value: "cancelled" },
  { label: "Skipped", value: "skipped" },
];

interface PropsOfSectionOfSimulationTrialHistory {
  onRetry: () => Promise<void>;
  stateOfTrials: StateOfQuery<TrialInSimulationList[]>;
}

const SectionOfSimulationTrialHistory = ({
  onRetry,
  stateOfTrials,
}: PropsOfSectionOfSimulationTrialHistory) => {
  const contentOfTrials = (() => {
    switch (stateOfTrials.kind) {
      case "error":
        return (
          <StateOfDataLoadingError
            description="The trial history could not be loaded."
            error={stateOfTrials.error}
            headingLevel="h3"
            onRetry={onRetry}
            title="Trial history unavailable"
          />
        );

      case "loading":
        return (
          <DataTableOfRecords<TrialInSimulationList>
            ariaLabelOfTable="Trial history"
            columns={COLUMNS_OF_TRIAL}
            countOfColumnsForSkeleton={5}
            countOfFiltersForSkeleton={1}
            data={[]}
            getRowId={(trial) => trial.id}
            idsOfHiddenColumns={["search", "filterForStatus"]}
            isLoading
            labelForSearch="Search trial history"
            minimumWidthOfTable="min-w-96"
            responsiveMode="horizontal-scroll"
            sizeOfFiltersForSkeleton="sm"
          />
        );

      case "idle":
        return (
          <Feedback
            assertive={false}
            border="dashed"
            description="Trial records will appear here as the simulation progresses."
            headingLevel="h3"
            icon={<IconHistory />}
            title="No trials available"
            tone="muted"
          />
        );

      case "data":
        return (
          <div className="flex min-w-0 flex-col gap-3">
            {typeof stateOfTrials.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                error={stateOfTrials.refreshError}
                headingLevel="h3"
                onRetry={onRetry}
              />
            )}

            {stateOfTrials.data.length === EMPTY ? (
              <Feedback
                assertive={false}
                border="dashed"
                description="Trial records will appear here as the simulation progresses."
                headingLevel="h3"
                icon={<IconHistory />}
                title="No trials available"
                tone="muted"
              />
            ) : (
              <DataTableOfRecords<TrialInSimulationList>
                ariaLabelOfTable="Trial history"
                classNameOfColumn={(idOfColumn) => CLASS_OF_TRIAL_COLUMN[idOfColumn] ?? ""}
                columns={COLUMNS_OF_TRIAL}
                data={stateOfTrials.data}
                getRowId={(trial) => trial.id}
                idsOfHiddenColumns={["search", "filterForStatus"]}
                labelForSearch="Search trial history"
                minimumWidthOfTable="min-w-96"
                renderEmptyState={(table, valueOfSearch) => {
                  const valueOfStatusFilter = table.getColumn("filterForStatus")?.getFilterValue();
                  const hasActiveFilter =
                    valueOfSearch.length > EMPTY ||
                    (typeof valueOfStatusFilter === "string" && valueOfStatusFilter !== "all");

                  return hasActiveFilter ? (
                    <Feedback
                      assertive={false}
                      border="dashed"
                      description="Try changing the search terms or status filter."
                      headingLevel="h3"
                      icon={<IconSearch />}
                      title="No matching trials"
                      tone="muted"
                    />
                  ) : (
                    <Feedback
                      assertive={false}
                      border="dashed"
                      description="Trial records will appear here as the simulation progresses."
                      headingLevel="h3"
                      icon={<IconHistory />}
                      title="No trials available"
                      tone="muted"
                    />
                  );
                }}
                renderResults={(table) => (
                  <ResultsOfDataTable
                    countOfItems={table.getFilteredRowModel().rows.length}
                    countOfTotalItems={table.getCoreRowModel().rows.length}
                    label="trials shown"
                  />
                )}
                renderToolbar={(table) => (
                  <FiltersOfDataTable>
                    <SelectForDataTableFilter
                      ariaLabel="Filter trials by status"
                      idOfColumn="filterForStatus"
                      options={OPTIONS_OF_TRIAL_STATUS_FILTER}
                      size="sm"
                      table={table}
                    />
                  </FiltersOfDataTable>
                )}
                responsiveMode="horizontal-scroll"
                sizeOfPage={20}
                sortingOfInitialState={[{ desc: true, id: "number" }]}
              />
            )}
          </div>
        );

      default: {
        const unhandledState: never = stateOfTrials;
        throw new Error("Unsupported query state.", {
          cause: unhandledState,
        });
      }
    }
  })();

  return (
    <Section display="inline" headingLevel="h2" title="Trial history">
      {contentOfTrials}
    </Section>
  );
};

export { SectionOfSimulationTrialHistory };
