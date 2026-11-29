import type { ReactElement } from "react";

import { createColumnHelper } from "@tanstack/react-table";

import type { DataTableFeatures } from "@/shared/components/collections/data-table/core/data-table-features";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { SortableColumnHeader } from "@/shared/components/collections/data-table/columns/sortable-column-header";
import { EntityNameButton } from "@/shared/components/collections/entity-name-button";
import { EntityNotes } from "@/shared/components/collections/entity-notes";
import { capitalizeFirst } from "@/shared/lib/strings";

interface EntitySummaryRecord {
  name: string;
  notes: string;
}

interface OptionsOfEntityColumns<TData extends EntitySummaryRecord> {
  namesOfEntity: NamesOfEntity;
  renderNameLink: (record: TData) => ReactElement;
}

const createEntityColumns = <TData extends EntitySummaryRecord>({
  namesOfEntity,
  renderNameLink,
}: OptionsOfEntityColumns<TData>) => {
  const columnHelper = createColumnHelper<DataTableFeatures, TData>();
  const labelOfEntity = capitalizeFirst(namesOfEntity.singular);

  return columnHelper.columns([
    columnHelper.accessor((record) => record.name, {
      cell: ({ row }) => (
        <EntityNameButton nativeButton={false} render={renderNameLink(row.original)}>
          {row.original.name}
        </EntityNameButton>
      ),
      header: ({ column }) => (
        <SortableColumnHeader
          ariaLabel={`Sort ${namesOfEntity.plural} by name`}
          direction={column.getIsSorted()}
          label={labelOfEntity}
          onToggle={() => {
            column.toggleSorting(column.getIsSorted() === "asc");
          }}
        />
      ),
      id: "name",
      sortFn: "text",
    }),
    columnHelper.accessor((record) => record.notes, {
      cell: ({ row }) => <EntityNotes notes={row.original.notes} variant="cell" />,
      enableSorting: false,
      header: "Notes",
      id: "notes",
    }),
    columnHelper.accessor((record) => `${record.name} ${record.notes}`, {
      cell: () => null,
      enableSorting: false,
      filterFn: "includesString",
      header: () => null,
      id: "search",
    }),
  ]);
};

export { createEntityColumns };
export type { EntitySummaryRecord, OptionsOfEntityColumns };
