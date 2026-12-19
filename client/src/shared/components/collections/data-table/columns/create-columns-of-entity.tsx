import type { ReactElement } from "react";

import { createColumnHelper } from "@tanstack/react-table";

import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { HeaderForSortableColumn } from "@/shared/components/collections/data-table/columns/header-for-sortable-column";

interface SummaryRecordOfEntity {
  name: string;
}

interface OptionsOfColumnsOfEntity<TData extends SummaryRecordOfEntity> {
  getSearchableText: (record: TData) => string;
  namesOfEntity: NamesOfEntity;
  renderNameLink: (record: TData) => ReactElement;
}

const createColumnsOfEntity = <TData extends SummaryRecordOfEntity>({
  getSearchableText,
  namesOfEntity,
  renderNameLink,
}: OptionsOfColumnsOfEntity<TData>) => {
  const helperOfColumns = createColumnHelper<FeaturesOfDataTable, TData>();
  return helperOfColumns.columns([
    helperOfColumns.accessor((record) => record.name, {
      cell: ({ row }) => (
        <ButtonForEntityName nativeButton={false} render={renderNameLink(row.original)}>
          {row.original.name}
        </ButtonForEntityName>
      ),
      header: ({ column }) => (
        <HeaderForSortableColumn
          ariaLabel={`Sort ${namesOfEntity.plural} by name`}
          direction={column.getIsSorted()}
          label="Name"
          onToggle={(event) => {
            column.toggleSorting(column.getIsSorted() === "asc", event.shiftKey);
          }}
        />
      ),
      id: "name",
      sortFn: "text",
    }),
    helperOfColumns.accessor((record) => getSearchableText(record), {
      cell: () => null,
      enableSorting: false,
      filterFn: "includesString",
      header: () => null,
      id: "search",
    }),
  ]);
};

export { createColumnsOfEntity };
export type { SummaryRecordOfEntity, OptionsOfColumnsOfEntity };
