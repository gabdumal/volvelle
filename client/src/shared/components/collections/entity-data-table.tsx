import type { RowData } from "@tanstack/react-table";
import type { ComponentType } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  DataTable,
  type PropsOfDataTable,
} from "@/shared/components/collections/data-table/data-table";
import { EmptySearchResults } from "@/shared/components/collections/empty-search-results";

type PropsOfEntityDataTable<TData extends RowData> = Omit<
  PropsOfDataTable<TData>,
  | "emptyResult"
  | "mobileRow"
  | "mobileSort"
  | "onSearchChange"
  | "searchLabel"
  | "searchPlaceholder"
  | "searchValue"
> & {
  mobileRow: ComponentType<{ record: TData }>;
  namesOfEntity: NamesOfEntity;
  onSearchChange: (value: string) => void;
  searchValue: string;
};

const EntityDataTable = <TData extends RowData>({
  namesOfEntity,
  searchValue,
  ...props
}: PropsOfEntityDataTable<TData>) => (
  <DataTable
    {...props}
    emptyResult={
      <EmptySearchResults nameOfEntity={namesOfEntity.plural} searchQuery={searchValue} />
    }
    mobileSort={{ columnId: "name", label: "Name" }}
    searchLabel={`Search ${namesOfEntity.plural}`}
    searchPlaceholder={`Search ${namesOfEntity.plural}...`}
    searchValue={searchValue}
  />
);

export { EntityDataTable };
export type { PropsOfEntityDataTable };
