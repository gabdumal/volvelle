import { createColumnHelper } from "@tanstack/react-table";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";
import type { DataTableFeatures } from "@/shared/components/collections/data-table/core/data-table-features";

import {
  VariantOptionBadges,
  VariantOriginBadges,
} from "@/features/variants/components/variant-display";
import {
  type VariantOriginFilter,
  type VariantStatusFilter,
  hasEffectiveOption,
  hasOriginOfType,
  hasVariantStatus,
  labelOfVariant,
  labelOfVariantOrigin,
  searchableTextOfVariant,
} from "@/features/variants/variant.utils";
import { SortableColumnHeader } from "@/shared/components/collections/data-table/columns/sortable-column-header";
import { EntityNameButton } from "@/shared/components/collections/entity-name-button";
import { Field, FieldLabel } from "@/shared/components/ui/field";

interface IncludeColumnOfVariant {
  disabled: boolean;
  onChange: (idOfVariant: string, isIncluded: boolean) => void;
}

interface OptionsOfVariantColumns {
  include?: IncludeColumnOfVariant;
  onSelectVariant: (variant: DtoOfVariant) => void;
}

const EMPTY_COLLECTION_LENGTH = 0;

const isVariantOriginFilter = (value: unknown): value is VariantOriginFilter =>
  value === "all" || value === "default" || value === "ruleset" || value === "cartesian";

const isVariantStatusFilter = (value: unknown): value is VariantStatusFilter =>
  value === "all" || value === "included" || value === "hidden";

const createColumnsOfVariant = ({ include, onSelectVariant }: OptionsOfVariantColumns) => {
  const columnHelper = createColumnHelper<DataTableFeatures, DtoOfVariant>();

  const nameColumn = columnHelper.accessor((variant) => labelOfVariant(variant), {
    cell: ({ row }) => (
      <div className="min-w-0">
        <EntityNameButton
          aria-label={`Open variant: ${labelOfVariant(row.original)}`}
          disabled={include ? include.disabled : false}
          onClick={() => {
            onSelectVariant(row.original);
          }}
        >
          {labelOfVariant(row.original)}
        </EntityNameButton>
        {row.original.notes.length > EMPTY_COLLECTION_LENGTH ? (
          <p className="max-w-xs truncate text-xs text-muted-foreground">{row.original.notes}</p>
        ) : null}
      </div>
    ),
    header: ({ column }) => (
      <SortableColumnHeader
        ariaLabel="Sort variants by name"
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
  const originsColumn = columnHelper.accessor(
    (variant) => variant.origins.map((origin) => labelOfVariantOrigin(origin)).join(" "),
    {
      cell: ({ row }) => <VariantOriginBadges origins={row.original.origins} />,
      enableSorting: false,
      header: "Origins",
      id: "origins",
    },
  );
  const optionsColumn = columnHelper.accessor((variant) => variant.effectiveOptions.join(" "), {
    cell: ({ row }) =>
      row.original.effectiveOptions.length > EMPTY_COLLECTION_LENGTH ? (
        <VariantOptionBadges options={row.original.effectiveOptions} />
      ) : (
        <span className="text-xs text-muted-foreground">Default options</span>
      ),
    enableSorting: false,
    header: "Options",
    id: "options",
  });
  const originFilterColumn = columnHelper.accessor((variant) => variant.origins, {
    enableSorting: false,
    filterFn: (row, _columnId, filterValue) =>
      hasOriginOfType(row.original, isVariantOriginFilter(filterValue) ? filterValue : "all"),
    header: () => null,
    id: "originFilter",
  });
  const optionFilterColumn = columnHelper.accessor((variant) => variant.effectiveOptions, {
    enableSorting: false,
    filterFn: (row, _columnId, filterValue) =>
      hasEffectiveOption(row.original, typeof filterValue === "string" ? filterValue : "all"),
    header: () => null,
    id: "optionFilter",
  });
  const statusFilterColumn = columnHelper.accessor((variant) => variant.isActive, {
    enableSorting: false,
    filterFn: (row, _columnId, filterValue) =>
      hasVariantStatus(row.original, isVariantStatusFilter(filterValue) ? filterValue : "all"),
    header: () => null,
    id: "statusFilter",
  });
  const searchColumn = columnHelper.accessor((variant) => searchableTextOfVariant(variant), {
    enableSorting: false,
    filterFn: "includesString",
    header: () => null,
    id: "search",
  });
  const includeColumn = include
    ? columnHelper.accessor((variant) => variant.isActive, {
        cell: ({ row }) => {
          const id = `include-${row.original.id}`;
          return (
            <Field className="w-auto justify-end" orientation="horizontal">
              <FieldLabel className="sr-only" htmlFor={id}>
                Include {labelOfVariant(row.original)}
              </FieldLabel>
              <input
                checked={row.original.isActive}
                className="size-4 accent-primary"
                disabled={include.disabled}
                id={id}
                onChange={(event) => {
                  include.onChange(row.original.id, event.currentTarget.checked);
                }}
                type="checkbox"
              />
            </Field>
          );
        },
        enableSorting: false,
        header: "Include",
        id: "include",
      })
    : null;

  const columns = [
    nameColumn,
    originsColumn,
    optionsColumn,
    originFilterColumn,
    optionFilterColumn,
    statusFilterColumn,
    searchColumn,
  ] as const;

  return includeColumn
    ? columnHelper.columns([...columns, includeColumn])
    : columnHelper.columns([...columns]);
};

export { createColumnsOfVariant };
export type { IncludeColumnOfVariant, OptionsOfVariantColumns };
