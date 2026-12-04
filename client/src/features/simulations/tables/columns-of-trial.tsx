import { createColumnHelper } from "@tanstack/react-table";

import type { DtoOfTrial } from "@/shared/api/generated/simulations/commands";
import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";

import { parseResultOfTrial } from "@/features/simulations/data-access/schemas-of-simulation";
import { formatDurationInSeconds } from "@/features/simulations/model/utilities-of-simulation";
import { BadgeForTrialStatus } from "@/features/simulations/views/badge-for-trial-status";
import { HeaderForSortableColumn } from "@/shared/components/collections/data-table/columns/header-for-sortable-column";

const helperOfTrialColumns = createColumnHelper<FeaturesOfDataTable, DtoOfTrial>();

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

export { CLASS_OF_TRIAL_COLUMN, COLUMNS_OF_TRIAL };
