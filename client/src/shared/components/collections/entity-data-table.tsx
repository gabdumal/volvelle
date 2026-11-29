import type { ColumnDef, RowData } from "@tanstack/react-table";
import type { ComponentType } from "react";

import type { DataTableFeatures } from "@/shared/components/collections/data-table/core/data-table-features";
import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  DataTable,
  DataTablePagination,
  DataTableToolbar,
  DataTableView,
} from "@/shared/components/collections/data-table";
import { EmptySearchResults } from "@/shared/components/collections/empty-search-results";

interface PropsOfEntityDataTable<TData extends RowData & { name: string; notes: string }> {
  columns: ColumnDef<DataTableFeatures, TData>[];
  data: TData[];
  getRowId: (record: TData) => string;
  mobileRow: ComponentType<{ record: TData }>;
  namesOfEntity: NamesOfEntity;
  onSearchChange: (value: string) => void;
  searchValue: string;
}

const EntityDataTable = <TData extends RowData & { name: string; notes: string }>({
  columns,
  data,
  getRowId,
  mobileRow,
  namesOfEntity,
  onSearchChange,
  searchValue,
}: PropsOfEntityDataTable<TData>) => (
  <DataTable
    columns={columns}
    data={data}
    getRowId={getRowId}
    onSearchChange={onSearchChange}
    searchValue={searchValue}
  >
    {(table) => (
      <>
        <DataTableToolbar
          mobileSort={{ columnId: "name", label: "Name" }}
          searchLabel={`Search ${namesOfEntity.plural}`}
          searchPlaceholder={`Search ${namesOfEntity.plural}...`}
          table={table}
        />
        <DataTableView
          emptyState={
            <EmptySearchResults nameOfEntity={namesOfEntity.plural} searchQuery={searchValue} />
          }
          mobileRow={mobileRow}
          responsiveMode="mobile-cards"
          table={table}
        />
        <DataTablePagination alwaysVisible table={table} />
      </>
    )}
  </DataTable>
);

export { EntityDataTable };
export type { PropsOfEntityDataTable };
