import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";

import type { SimulationInVariantList } from "@/shared/api/generated/simulations/commands";
import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { compareStatusesOfSimulation } from "@/features/simulations/model/status-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { DataTableOfRecords } from "@/shared/components/collections/data-table-of-records";
import { HeaderForSortableColumn } from "@/shared/components/collections/data-table/columns/header-for-sortable-column";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { EmptyStateForSearchResults } from "@/shared/components/collections/empty-state-for-search-results";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";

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
  const helperOfColumns = createColumnHelper<FeaturesOfDataTable, SimulationInVariantList>();

  const columnForName = helperOfColumns.accessor((simulation) => simulation.name, {
    cell: ({ row }) => (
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
            search={(previous) => ({ ...previous, tab: "variants" })}
            to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
          />
        }
      >
        {row.original.name}
      </ButtonForEntityName>
    ),
    header: ({ column }) => (
      <HeaderForSortableColumn
        ariaLabel="Sort simulations by name"
        direction={column.getIsSorted()}
        label="Name"
        onToggle={(event) => {
          column.toggleSorting(column.getIsSorted() === "asc", event.shiftKey);
        }}
      />
    ),
    id: "name",
    sortFn: "text",
  });

  const columnForStatus = helperOfColumns.accessor((simulation) => simulation.status, {
    cell: ({ row }) => <BadgeForSimulationStatus status={row.original.status} />,
    header: ({ column }) => (
      <HeaderForSortableColumn
        ariaLabel="Sort simulations by status"
        direction={column.getIsSorted()}
        label="Status"
        onToggle={(event) => {
          column.toggleSorting(column.getIsSorted() === "asc", event.shiftKey);
        }}
      />
    ),
    id: "status",
    sortFn: (rowA, rowB) => compareStatusesOfSimulation(rowA.original.status, rowB.original.status),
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
          onToggle={(event) => {
            column.toggleSorting(column.getIsSorted() === "asc", event.shiftKey);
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
        onToggle={(event) => {
          column.toggleSorting(column.getIsSorted() === "asc", event.shiftKey);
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

interface PropsOfTableOfSimulationsForVariant {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
  simulations: readonly SimulationInVariantList[];
}

const TableOfSimulationsForVariant = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
  simulations,
}: PropsOfTableOfSimulationsForVariant) => {
  const dataOfTable = useMemo(() => [...simulations], [simulations]);
  const columns = useMemo(
    () => createColumnsOfSimulation({ idOfProject, idOfPrototype, idOfVariant }),
    [idOfProject, idOfPrototype, idOfVariant],
  );

  return (
    <DataTableOfRecords
      alwaysVisiblePagination
      ariaLabelOfTable="Simulations for this variant"
      classNameOfColumn={(idOfColumn) =>
        ({
          createdAt: "min-w-44 whitespace-nowrap",
          name: "min-w-64 whitespace-normal",
          status: "min-w-28",
          trials: "min-w-24 text-right",
        })[idOfColumn] ?? ""
      }
      columns={columns}
      data={dataOfTable}
      getRowId={(simulation) => simulation.id}
      idsOfHiddenColumns={["search"]}
      labelForSearch="Search simulations"
      minimumWidthOfTable="min-w-96"
      renderEmptyState={(_table, queryOfSearch) => (
        <EmptyStateForSearchResults
          headingLevel="h3"
          nameOfEntity="simulations"
          queryOfSearch={queryOfSearch}
        />
      )}
      renderResults={(table) => (
        <ResultsOfDataTable
          countOfItems={table.getFilteredRowModel().rows.length}
          countOfTotalItems={simulations.length}
          label="simulations shown"
        />
      )}
      responsiveMode="horizontal-scroll"
      sizeOfPage={10}
      sortingOfInitialState={[
        { desc: false, id: "status" },
        { desc: true, id: "createdAt" },
      ]}
    />
  );
};

interface PropsOfSectionOfSimulationsForVariant {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

const SectionOfSimulationsForVariant = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: PropsOfSectionOfSimulationsForVariant) => {
  const { data: simulations } = useSuspenseQuery(queriesOfSimulation.list(idOfVariant));

  return (
    <Section
      pills={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{ idOfProject, idOfPrototype, idOfVariant }}
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create"
            />
          }
          size="sm"
        >
          <IconPlus aria-hidden="true" />
          Create simulation
        </Button>
      }
      title="Simulations"
    >
      {simulations.length === EMPTY ? (
        <EmptyStateForCollection
          description="Create a Simulation to execute Trials for this Variant."
          headingLevel="h3"
          nameOfEntity="simulation"
        />
      ) : (
        <TableOfSimulationsForVariant
          idOfProject={idOfProject}
          idOfPrototype={idOfPrototype}
          idOfVariant={idOfVariant}
          simulations={simulations}
        />
      )}
    </Section>
  );
};

export { SectionOfSimulationsForVariant };
