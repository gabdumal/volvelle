import { IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";

import type { SimulationInVariantList } from "@/shared/api/generated/simulations/commands";
import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { HeaderForSortableColumn } from "@/shared/components/collections/data-table/columns/header-for-sortable-column";
import { PaginationOfDataTable } from "@/shared/components/collections/data-table/controls/pagination-of-data-table";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { ToolbarOfDataTable } from "@/shared/components/collections/data-table/controls/toolbar-of-data-table";
import { DataTable } from "@/shared/components/collections/data-table/core/data-table";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { ViewOfDataTable } from "@/shared/components/collections/data-table/views/view-of-data-table";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { EmptyStateForSearchResults } from "@/shared/components/collections/empty-state-for-search-results";
import { MobileRowOfResource } from "@/shared/components/collections/mobile-row-of-resource";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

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

interface PropsOfMobileRowOfSimulation {
  record: SimulationInVariantList;
}

const MobileRowOfSimulation = ({ record: simulation }: PropsOfMobileRowOfSimulation) => {
  const { idOfProject, idOfPrototype, idOfVariant } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
  });

  return (
    <MobileRowOfResource
      name={simulation.name}
      render={
        <Link
          params={{
            idOfProject,
            idOfPrototype,
            idOfSimulation: simulation.id,
            idOfVariant,
          }}
          to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
        />
      }
    />
  );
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
    <DataTable
      columns={columns}
      data={dataOfTable}
      getRowId={(simulation) => simulation.id}
      idsOfHiddenColumns={["search"]}
      sizeOfPage={10}
    >
      {(table) => {
        const countOfFilteredSimulations = table.getFilteredRowModel().rows.length;
        const searchFilter = table.getColumn("search")?.getFilterValue();
        const queryOfSearch = typeof searchFilter === "string" ? searchFilter : "";
        const emptyState =
          simulations.length === EMPTY ? (
            <EmptyStateForCollection
              description="Create a simulation to run repeated trials with explicit player-to-agent assignments."
              headingLevel="h3"
              nameOfEntity="simulation"
            />
          ) : (
            <EmptyStateForSearchResults
              headingLevel="h3"
              nameOfEntity="simulations"
              queryOfSearch={queryOfSearch}
            />
          );

        return (
          <>
            <ToolbarOfDataTable
              labelForSearch="Search simulations"
              mobileSort={{ idOfColumn: "name", label: "Name" }}
              table={table}
            />
            <ResultsOfDataTable
              countOfItems={countOfFilteredSimulations}
              countOfTotalItems={simulations.length}
              label="simulations shown"
            />
            <ViewOfDataTable
              ariaLabelOfTable="Simulations for this variant"
              classNameOfColumn={(idOfColumn) =>
                ({
                  createdAt: "min-w-44 whitespace-nowrap",
                  name: "min-w-64 whitespace-normal",
                  status: "min-w-28",
                  trials: "min-w-24 text-right",
                })[idOfColumn] ?? ""
              }
              emptyState={emptyState}
              minimumWidthOfTable="min-w-96"
              responsiveMode="mobile-cards"
              rowForMobile={MobileRowOfSimulation}
              table={table}
            />
            <PaginationOfDataTable alwaysVisible table={table} />
          </>
        );
      }}
    </DataTable>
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
  const simulationsQuery = useQuery(queriesOfSimulation.list(idOfVariant));
  const stateOfSimulations = stateOfQuery(simulationsQuery);

  const contentOfSimulations = (() => {
    switch (stateOfSimulations.kind) {
      case "loading":
        return <SkeletonOfDataTable countOfColumns={4} responsiveMode="mobile-cards" />;

      case "error":
        return (
          <StateOfDataLoadingError
            description="The simulations for this variant could not be loaded."
            error={stateOfSimulations.error}
            headingLevel="h3"
            onRetry={async () => {
              await simulationsQuery.refetch({ throwOnError: true });
            }}
            title="Simulations could not be loaded"
          />
        );

      case "data":
        return (
          <div className="flex min-w-0 flex-col gap-3">
            {typeof stateOfSimulations.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                error={stateOfSimulations.refreshError}
                onRetry={async () => {
                  await simulationsQuery.refetch({ throwOnError: true });
                }}
              />
            )}
            <TableOfSimulationsForVariant
              idOfProject={idOfProject}
              idOfPrototype={idOfPrototype}
              idOfVariant={idOfVariant}
              simulations={stateOfSimulations.data}
            />
          </div>
        );

      case "idle":
        return null;

      default: {
        const unhandledState: never = stateOfSimulations;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();

  return (
    <Section
      actions={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{ idOfProject, idOfPrototype, idOfVariant }}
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
      variant="data-table"
    >
      {contentOfSimulations}
    </Section>
  );
};

export { SectionOfSimulationsForVariant };
