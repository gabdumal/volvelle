import type { ColumnDef, RowData } from "@tanstack/react-table";
import type { ComponentType } from "react";

import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";
import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  DataTable,
  PaginationOfDataTable,
  ToolbarOfDataTable,
  ViewOfDataTable,
} from "@/shared/components/collections/data-table";
import { EmptyStateForSearchResults } from "@/shared/components/collections/empty-state-for-search-results";

interface PropsOfDataTableOfEntities<TData extends RowData & { name: string; notes: string }> {
  columns: ColumnDef<FeaturesOfDataTable, TData>[];
  data: TData[];
  getRowId: (record: TData) => string;
  namesOfEntity: NamesOfEntity;
  onSearchChange: (value: string) => void;
  rowForMobile: ComponentType<{ record: TData }>;
  valueOfSearch: string;
}

const DataTableOfEntities = <TData extends RowData & { name: string; notes: string }>({
  columns,
  data,
  getRowId,
  namesOfEntity,
  onSearchChange,
  rowForMobile,
  valueOfSearch,
}: PropsOfDataTableOfEntities<TData>) => (
  <DataTable
    columns={columns}
    data={data}
    getRowId={getRowId}
    onSearchChange={onSearchChange}
    valueOfSearch={valueOfSearch}
  >
    {(table) => (
      <>
        <ToolbarOfDataTable
          labelForSearch={`Search ${namesOfEntity.plural}`}
          mobileSort={{ idOfColumn: "name", label: "Name" }}
          table={table}
        />
        <ViewOfDataTable
          ariaLabelOfTable={namesOfEntity.plural}
          emptyState={
            <EmptyStateForSearchResults
              nameOfEntity={namesOfEntity.plural}
              queryOfSearch={valueOfSearch}
            />
          }
          responsiveMode="mobile-cards"
          rowForMobile={rowForMobile}
          table={table}
        />
        <PaginationOfDataTable alwaysVisible table={table} />
      </>
    )}
  </DataTable>
);

export { DataTableOfEntities };
export type { PropsOfDataTableOfEntities };
