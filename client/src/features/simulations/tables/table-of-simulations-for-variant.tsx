import { useMemo } from "react";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { createColumnsOfSimulation } from "@/features/simulations/tables/columns-of-simulation";
import { MobileRowOfSimulation } from "@/features/simulations/tables/mobile-row-of-simulation";
import { PaginationOfDataTable } from "@/shared/components/collections/data-table/controls/pagination-of-data-table";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { ToolbarOfDataTable } from "@/shared/components/collections/data-table/controls/toolbar-of-data-table";
import { DataTable } from "@/shared/components/collections/data-table/core/data-table";
import { ViewOfDataTable } from "@/shared/components/collections/data-table/views/view-of-data-table";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { EmptyStateForSearchResults } from "@/shared/components/collections/empty-state-for-search-results";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfTableOfSimulationsForVariant {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
  simulations: readonly DtoOfSimulation[];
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
              nameOfEntity="simulation"
            />
          ) : (
            <EmptyStateForSearchResults nameOfEntity="simulations" queryOfSearch={queryOfSearch} />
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
              minimumWidthOfTable="min-w-176"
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

export { TableOfSimulationsForVariant };
export type { PropsOfTableOfSimulationsForVariant };
