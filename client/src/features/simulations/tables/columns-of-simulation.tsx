import { Link } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";
import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";

import { BadgeForSimulationStatus } from "@/features/simulations/components/badge-for-simulation-status";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { HeaderForSortableColumn } from "@/shared/components/collections/data-table/columns/header-for-sortable-column";
import { NotesOfEntity } from "@/shared/components/collections/notes-of-entity";

interface OptionsOfColumnsOfSimulation {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

const createColumnsOfSimulation = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: OptionsOfColumnsOfSimulation) => {
  const helperOfColumns = createColumnHelper<FeaturesOfDataTable, DtoOfSimulation>();

  const columnForName = helperOfColumns.accessor((simulation) => simulation.name, {
    cell: ({ row }) => (
      <div className="min-w-0">
        <ButtonForEntityName
          nativeButton={false}
          render={
            <Link
              params={{
                idOfProject,
                idOfPrototype,
                idOfSimulation: row.original.id,
                idOfVariant,
              }}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
            />
          }
        >
          {row.original.name}
        </ButtonForEntityName>
        <NotesOfEntity notes={row.original.notes} variant="cell" />
      </div>
    ),
    header: ({ column }) => (
      <HeaderForSortableColumn
        ariaLabel="Sort simulations by name"
        direction={column.getIsSorted()}
        label="Name"
        onToggle={() => {
          column.toggleSorting(column.getIsSorted() === "asc");
        }}
      />
    ),
    id: "name",
    sortFn: "text",
  });

  const columnForStatus = helperOfColumns.accessor((simulation) => simulation.status, {
    cell: ({ row }) => <BadgeForSimulationStatus status={row.original.status} />,
    header: "Status",
    id: "status",
  });

  const columnForTrialCount = helperOfColumns.accessor(
    (simulation) => simulation.countOfTrialsRequested,
    {
      cell: ({ row }) => (
        <span className="tabular-nums">{row.original.countOfTrialsRequested.toLocaleString()}</span>
      ),
      header: ({ column }) => (
        <HeaderForSortableColumn
          ariaLabel="Sort simulations by number of trials"
          direction={column.getIsSorted()}
          label="Trials"
          onToggle={() => {
            column.toggleSorting(column.getIsSorted() === "asc");
          }}
        />
      ),
      id: "trials",
    },
  );

  const columnForCreatedAt = helperOfColumns.accessor((simulation) => simulation.createdAt, {
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(),
    header: ({ column }) => (
      <HeaderForSortableColumn
        ariaLabel="Sort simulations by creation date"
        direction={column.getIsSorted()}
        label="Created"
        onToggle={() => {
          column.toggleSorting(column.getIsSorted() === "asc");
        }}
      />
    ),
    id: "createdAt",
    sortFn: "text",
  });

  const columnForSearch = helperOfColumns.accessor(
    (simulation) => `${simulation.name} ${simulation.notes} ${simulation.status}`,
    {
      enableSorting: false,
      filterFn: "includesString",
      header: () => null,
      id: "search",
    },
  );

  return helperOfColumns.columns([
    columnForName,
    columnForStatus,
    columnForTrialCount,
    columnForCreatedAt,
    columnForSearch,
  ]);
};

export { createColumnsOfSimulation };
export type { OptionsOfColumnsOfSimulation };
