import { Link } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";

import type {
  OptionOfPrototype_Serialize,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";
import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";

import {
  type FilterForOriginOfVariant,
  type FilterForStatusOfVariant,
  hasOptionSelection,
  hasOriginOfType,
  hasStatusOfVariant,
  labelOfOriginOfVariant,
  labelOfVariant,
  searchableTextOfVariant,
} from "@/features/variants/model/utilities-of-variant";
import {
  BadgesOfVariantOptionSelections,
  BadgesOfVariantOrigins,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/badges-of-variant";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { HeaderForSortableColumn } from "@/shared/components/collections/data-table/columns/header-for-sortable-column";
import { Checkbox } from "@/shared/components/ui/checkbox";

interface IncludeColumnOfVariant {
  disabled: boolean;
  onChange: (idOfVariant: string, isIncluded: boolean) => void;
}

interface OptionsOfVariantColumns {
  idOfProject: string;
  idOfPrototype: string;
  include?: IncludeColumnOfVariant;
  options: readonly OptionOfPrototype_Serialize[];
}

const LinkToVariant = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
  name,
}: {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
  name: string;
}) => (
  <ButtonForEntityName
    aria-label={`Open variant: ${name}`}
    nativeButton={false}
    render={
      <Link
        params={{ idOfProject, idOfPrototype, idOfVariant }}
        search={(previous) => ({ ...previous, tab: "variants" })}
        to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant"
      />
    }
  >
    {name}
  </ButtonForEntityName>
);

const isFilterForOriginOfVariant = (value: unknown): value is FilterForOriginOfVariant =>
  value === "all" || value === "default" || value === "ruleset" || value === "unmatched";

const isFilterForStatusOfVariant = (value: unknown): value is FilterForStatusOfVariant =>
  value === "all" || value === "included" || value === "hidden";

const createColumnsOfVariant = ({
  idOfProject,
  idOfPrototype,
  include,
  options,
}: OptionsOfVariantColumns) => {
  const helperOfColumns = createColumnHelper<FeaturesOfDataTable, VariantInPrototypeList>();

  const columnForName = helperOfColumns.accessor((variant) => labelOfVariant(variant), {
    cell: ({ row }) => (
      <LinkToVariant
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        idOfVariant={row.original.id}
        name={labelOfVariant(row.original)}
      />
    ),
    header: ({ column }) => (
      <HeaderForSortableColumn
        ariaLabel="Sort variants by name"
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
  const columnForOrigins = helperOfColumns.accessor(
    (variant) => variant.origins.map((origin) => labelOfOriginOfVariant(origin)).join(" "),
    {
      cell: ({ row }) => <BadgesOfVariantOrigins origins={row.original.origins} />,
      header: ({ column }) => (
        <HeaderForSortableColumn
          ariaLabel="Sort variants by origins"
          direction={column.getIsSorted()}
          label="Origins"
          onToggle={(event) => {
            column.toggleSorting(column.getIsSorted() === "asc", event.shiftKey);
          }}
        />
      ),
      id: "origins",
      sortFn: "text",
    },
  );
  const columnForOptions = helperOfColumns.accessor(
    (variant) => searchableTextOfVariant(variant, options),
    {
      cell: ({ row }) => (
        <BadgesOfVariantOptionSelections options={options} variant={row.original} />
      ),
      enableSorting: false,
      header: "Options",
      id: "options",
    },
  );
  const columnForFilterOfOriginOfVariant = helperOfColumns.accessor((variant) => variant.origins, {
    enableSorting: false,
    filterFn: (row, _idOfColumn, valueOfFilter) =>
      hasOriginOfType(
        row.original,
        isFilterForOriginOfVariant(valueOfFilter) ? valueOfFilter : "all",
      ),
    header: () => null,
    id: "filterForOriginOfVariant",
  });
  const columnForFilterOfOptionItemOfVariant = helperOfColumns.accessor(
    (variant) => variant.optionSelections.map((selection) => selection.idOfOptionItem),
    {
      enableSorting: false,
      filterFn: (row, _idOfColumn, valueOfFilter) =>
        hasOptionSelection(row.original, typeof valueOfFilter === "string" ? valueOfFilter : "all"),
      header: () => null,
      id: "filterForOptionItemOfVariant",
    },
  );
  const columnForFilterOfStatusOfVariant = helperOfColumns.accessor((variant) => variant.isActive, {
    enableSorting: false,
    filterFn: (row, _idOfColumn, valueOfFilter) =>
      hasStatusOfVariant(
        row.original,
        isFilterForStatusOfVariant(valueOfFilter) ? valueOfFilter : "all",
      ),
    header: () => null,
    id: "filterForStatusOfVariant",
  });
  const columnOfSearch = helperOfColumns.accessor(
    (variant) => searchableTextOfVariant(variant, options),
    {
      enableSorting: false,
      filterFn: "includesString",
      header: () => null,
      id: "search",
    },
  );
  const columnForInclusion = include
    ? helperOfColumns.accessor((variant) => variant.isActive, {
        cell: ({ row }) => (
          <Checkbox
            aria-label={`Include ${labelOfVariant(row.original)}`}
            checked={row.original.isActive}
            disabled={include.disabled}
            onCheckedChange={(checked) => {
              include.onChange(row.original.id, checked);
            }}
          />
        ),
        enableSorting: false,
        header: "Include",
        id: "include",
      })
    : null;

  const columns = [
    columnForName,
    columnForOrigins,
    columnForOptions,
    columnForFilterOfOriginOfVariant,
    columnForFilterOfOptionItemOfVariant,
    columnForFilterOfStatusOfVariant,
    columnOfSearch,
  ] as const;

  return columnForInclusion
    ? helperOfColumns.columns([...columns, columnForInclusion])
    : helperOfColumns.columns([...columns]);
};

export { createColumnsOfVariant };
export type { IncludeColumnOfVariant };
