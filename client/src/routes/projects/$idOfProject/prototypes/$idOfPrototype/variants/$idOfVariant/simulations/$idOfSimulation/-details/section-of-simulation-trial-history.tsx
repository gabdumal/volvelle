import type { InfiniteData, UseInfiniteQueryResult } from "@tanstack/react-query";

import { IconHistory, IconHistoryOff, IconSearch } from "@tabler/icons-react";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo, useState } from "react";

import type {
  ResponseOfTrialPage_Serialize,
  TrialInSimulationList,
} from "@/shared/api/generated/simulations/commands";
import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import {
  type StatusOfSimulation,
  isActiveStatusOfSimulation,
} from "@/features/simulations/model/status-of-simulation";
import { DialogOfTrialResult } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/dialog-of-trial-result";
import { DataTableOfRecords } from "@/shared/components/collections/data-table-of-records";
import { HeaderForSortableColumn } from "@/shared/components/collections/data-table/columns/header-for-sortable-column";
import { FiltersOfDataTable } from "@/shared/components/collections/data-table/controls/filters-of-data-table";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { SelectForDataTableFilter } from "@/shared/components/collections/data-table/controls/select-for-data-table-filter";
import { Feedback } from "@/shared/components/feedback/feedback";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Section } from "@/shared/components/layout/section";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { reportError } from "@/shared/diagnostics/report-error";
import { formatDurationValueInSeconds } from "@/shared/lib/time";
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
  (trial) => trial.numberOfWinningPlayer ?? null,
  {
    cell: ({ row }) => {
      const { numberOfWinningPlayer } = row.original;
      return typeof numberOfWinningPlayer === "number" ? (
        <span>
          Player <span className="tabular-nums">{numberOfWinningPlayer}</span>
        </span>
      ) : (
        "—"
      );
    },
    header: "Winner",
    id: "winner",
  },
);

const columnForDuration = helperOfTrialColumns.accessor((trial) => trial.durationInMilliseconds, {
  cell: ({ row }) => {
    const duration = row.original.durationInMilliseconds;
    if (duration === null) {
      return "—";
    }
    const durationAsNumber = Number(duration);
    return Number.isSafeInteger(durationAsNumber) ? (
      <>
        <span className="tabular-nums">{formatDurationValueInSeconds(durationAsNumber)}</span> s
      </>
    ) : (
      <span className="tabular-nums">{duration} ms</span>
    );
  },
  header: "Duration",
  id: "duration",
  sortFn: "alphanumeric",
});

const columnForDetails = helperOfTrialColumns.accessor(
  (trial) => trial.messageOfFailure ?? trial.terminationReason ?? "—",
  {
    cell: ({ row }) => (
      <span className="whitespace-normal">
        {row.original.messageOfFailure ?? row.original.terminationReason ?? "—"}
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
  (trial) =>
    [
      trial.number,
      trial.status,
      trial.numberOfWinningPlayer === null ? null : `Player ${trial.numberOfWinningPlayer}`,
      trial.durationInMilliseconds,
      trial.countOfMoves,
      trial.messageOfFailure,
      trial.terminationReason,
    ]
      .filter((value) => value !== null && typeof value !== "undefined")
      .join(" "),
  {
    enableSorting: false,
    filterFn: "includesString",
    header: () => null,
    id: "search",
  },
);

const createColumnsOfTrial = (onOpenResult: (trial: TrialInSimulationList) => void) =>
  helperOfTrialColumns.columns([
    columnForNumber,
    columnForStatus,
    columnForWinner,
    columnForDuration,
    columnForDetails,
    helperOfTrialColumns.accessor((trial) => trial.id, {
      cell: ({ row }) => (
        <Button
          disabled={row.original.status === "pending" || row.original.status === "running"}
          onClick={() => {
            onOpenResult(row.original);
          }}
          size="sm"
          variant="outline"
        >
          View
        </Button>
      ),
      enableSorting: false,
      header: "Result",
      id: "result",
    }),
    columnForStatusFilter,
    columnForSearch,
  ]);

const CLASS_OF_TRIAL_COLUMN: Readonly<Record<string, string>> = {
  details: "min-w-72 whitespace-normal",
  duration: "w-32 whitespace-nowrap text-right",
  number: "w-24 whitespace-nowrap",
  result: "w-24",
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

const PRESENTATION_OF_TRIAL_HISTORY_BY_ACTIVE_STATUS = {
  pausing: {
    description:
      "The simulation is finishing its active trials before pausing. Trial history will appear when it has paused.",
    title: "Simulation is pausing",
  },
  queued: {
    description:
      "This simulation is waiting for an execution slot. Trial history will appear after execution pauses or finishes.",
    title: "Simulation is queued",
  },
  running: {
    description:
      "Trial records are hidden while execution is active. Follow the live progress above, or pause the simulation to inspect completed trials.",
    title: "Simulation is running",
  },
} satisfies Record<"pausing" | "queued" | "running", { description: string; title: string }>;

interface PropsOfSectionOfSimulationTrialHistory {
  idOfSimulation: string;
  onLoadMore: () => Promise<void>;
  onRetry: () => Promise<void>;
  query: UseInfiniteQueryResult<InfiniteData<ResponseOfTrialPage_Serialize, number>>;
  status: StatusOfSimulation;
}

const SectionOfSimulationTrialHistory = ({
  idOfSimulation,
  onLoadMore,
  onRetry,
  query,
  status,
}: PropsOfSectionOfSimulationTrialHistory) => {
  const [selectedTrial, setSelectedTrial] = useState<TrialInSimulationList | null>(null);
  const columnsOfTrial = useMemo(() => createColumnsOfTrial(setSelectedTrial), [setSelectedTrial]);
  const trials = query.data?.pages.flatMap((page) => page.items) ?? [];
  const hasMoreTrials = query.hasNextPage;
  const isLoadingMore = query.isFetchingNextPage;
  const errorOfLoadingMore = query.isFetchNextPageError ? query.error : null;
  const handleLoadMore = (): void => {
    onLoadMore().catch((error: unknown) => {
      reportError(error, {
        boundary: "tauri-command",
        component: "SectionOfSimulationTrialHistory",
        feature: "simulations",
        operation: "loadMoreTrials",
        resource: idOfSimulation,
      });
    });
  };

  const contentOfTrials = (() => {
    if (isActiveStatusOfSimulation(status)) {
      return (
        <Feedback
          assertive={false}
          border="dashed"
          description={PRESENTATION_OF_TRIAL_HISTORY_BY_ACTIVE_STATUS[status].description}
          headingLevel="h3"
          icon={<IconHistoryOff />}
          title={PRESENTATION_OF_TRIAL_HISTORY_BY_ACTIVE_STATUS[status].title}
          tone="muted"
        />
      );
    }

    if (!query.data) {
      if (query.isPending) {
        return (
          <DataTableOfRecords<TrialInSimulationList>
            ariaLabelOfTable="Trial history"
            columns={columnsOfTrial}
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
      }

      return (
        <StateOfDataLoadingError
          description="The trial history could not be loaded."
          error={query.error}
          headingLevel="h3"
          onRetry={onRetry}
          title="Trial history unavailable"
        />
      );
    }

    return (
      <div className="flex min-w-0 flex-col gap-3">
        {query.isRefetchError && !query.isFetchNextPageError ? (
          <DataRefreshWarning error={query.error} headingLevel="h3" onRetry={onRetry} />
        ) : null}

        {trials.length === EMPTY ? (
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
            columns={columnsOfTrial}
            data={trials}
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
            sortingOfInitialState={[{ desc: false, id: "number" }]}
          />
        )}

        {hasMoreTrials ? (
          <ContainerOfPills>
            <Button disabled={isLoadingMore} onClick={handleLoadMore} size="sm" variant="secondary">
              {isLoadingMore ? "Loading…" : "Load more trials"}
            </Button>
          </ContainerOfPills>
        ) : null}

        {trials.length === EMPTY || !hasMoreTrials ? null : (
          <p className="text-xs text-muted-foreground">
            Search and status filters apply to loaded trials only. Load more trials to include
            additional records.
          </p>
        )}

        {errorOfLoadingMore === null ? null : (
          <DataRefreshWarning
            description="Additional Trial records could not be loaded. Your existing history is still available."
            error={errorOfLoadingMore}
            headingLevel="h3"
            onRetry={onRetry}
          />
        )}
      </div>
    );
  })();

  return (
    <Section display="inline" headingLevel="h2" title="Trial history">
      {contentOfTrials}
      <DialogOfTrialResult
        idOfSimulation={idOfSimulation}
        idOfTrial={selectedTrial?.id ?? null}
        numberOfTrial={selectedTrial?.number ?? null}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedTrial(null);
          }
        }}
      />
    </Section>
  );
};

export { SectionOfSimulationTrialHistory };
