import { type ReactNode, useMemo } from "react";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import {
  type IncludeColumnOfVariant,
  createColumnsOfVariant,
} from "@/features/variants/tables/columns-of-variant";
import {
  OPTIONS_OF_ORIGIN_FILTER,
  OPTIONS_OF_STATUS_FILTER,
} from "@/features/variants/tables/options-of-variant-filter";
import { ActionsOfDataTable } from "@/shared/components/collections/data-table/controls/actions-of-data-table";
import { ButtonToClearFiltersOfDataTable } from "@/shared/components/collections/data-table/controls/button-to-clear-filters-of-data-table";
import { FiltersOfDataTable } from "@/shared/components/collections/data-table/controls/filters-of-data-table";
import { PaginationOfDataTable } from "@/shared/components/collections/data-table/controls/pagination-of-data-table";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { SelectForDataTableFilter } from "@/shared/components/collections/data-table/controls/select-for-data-table-filter";
import { ToolbarOfDataTable } from "@/shared/components/collections/data-table/controls/toolbar-of-data-table";
import { DataTable } from "@/shared/components/collections/data-table/core/data-table";
import { ViewOfDataTable } from "@/shared/components/collections/data-table/views/view-of-data-table";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";

interface PropsOfTableOfVariants {
  actionsOfSection?: ReactNode;
  description: string;
  footer?: ReactNode;
  idOfProject: string;
  idOfPrototype: string;
  include?: IncludeColumnOfVariant;
  messageOfEmptyState: string;
  onBulkActivationChange?: (
    variantsAfterFiltering: readonly DtoOfVariant[],
    isActive: boolean,
  ) => void;
  renderResults?: (countOfFilteredVariants: number) => ReactNode;
  title: string;
  variants: readonly DtoOfVariant[];
}

const LENGTH_OF_EMPTY_COLLECTION = 0;

const CLASS_OF_TABLE_COLUMN: Readonly<Record<string, string>> = {
  include: "w-28 text-right",
  name: "min-w-52 whitespace-normal",
  options: "min-w-72 whitespace-normal",
  origins: "min-w-52 whitespace-normal",
};

const TableOfVariants = ({
  actionsOfSection,
  description,
  footer,
  idOfProject,
  idOfPrototype,
  include,
  messageOfEmptyState,
  onBulkActivationChange,
  renderResults,
  title,
  variants,
}: PropsOfTableOfVariants) => {
  const optionsOfVariants = useMemo(
    () =>
      Array.from(new Set(variants.flatMap((variant) => variant.optionsInEffect))).sort(
        (left, right) => left.localeCompare(right),
      ),
    [variants],
  );
  const optionsOfOptionFilter = useMemo(
    () => [
      { label: "All options", value: "all" },
      ...optionsOfVariants.map((option) => ({ label: option, value: option })),
    ],
    [optionsOfVariants],
  );
  const dataOfTable = useMemo(() => [...variants], [variants]);
  const columns = useMemo(
    () => createColumnsOfVariant({ idOfProject, idOfPrototype, include }),
    [idOfProject, idOfPrototype, include],
  );

  return (
    <Section actions={actionsOfSection} subtitle={description} title={title} variant="data-table">
      <DataTable
        columns={columns}
        data={dataOfTable}
        getRowId={(variant) => variant.id}
        idsOfHiddenColumns={[
          "search",
          "filterForOriginOfVariant",
          "filterForOptionsInEffectOfVariant",
          "filterForStatusOfVariant",
        ]}
        sizeOfPage={20}
      >
        {(table) => {
          const variantsAfterFiltering = table
            .getFilteredRowModel()
            .rows.map((row) => row.original);
          const countOfFilteredVariants = variantsAfterFiltering.length;
          const areBulkActionsDisabled =
            countOfFilteredVariants === LENGTH_OF_EMPTY_COLLECTION || include?.disabled === true;

          return (
            <>
              <ToolbarOfDataTable labelForSearch="Search variants" table={table}>
                <FiltersOfDataTable>
                  {include ? (
                    <SelectForDataTableFilter
                      ariaLabel="Filter by inclusion status"
                      idOfColumn="filterForStatusOfVariant"
                      options={OPTIONS_OF_STATUS_FILTER}
                      table={table}
                    />
                  ) : null}
                  <SelectForDataTableFilter
                    ariaLabel="Filter by origin"
                    idOfColumn="filterForOriginOfVariant"
                    options={OPTIONS_OF_ORIGIN_FILTER}
                    table={table}
                  />
                  <SelectForDataTableFilter
                    ariaLabel="Filter by option in effect"
                    idOfColumn="filterForOptionsInEffectOfVariant"
                    options={optionsOfOptionFilter}
                    table={table}
                  />
                  <ButtonToClearFiltersOfDataTable table={table} />
                </FiltersOfDataTable>
              </ToolbarOfDataTable>

              {include && onBulkActivationChange ? (
                <ActionsOfDataTable>
                  <Button
                    disabled={areBulkActionsDisabled}
                    onClick={() => {
                      onBulkActivationChange(variantsAfterFiltering, true);
                    }}
                    size="sm"
                    variant="outline"
                  >
                    Include filtered
                  </Button>
                  <Button
                    disabled={areBulkActionsDisabled}
                    onClick={() => {
                      onBulkActivationChange(variantsAfterFiltering, false);
                    }}
                    size="sm"
                    variant="outline"
                  >
                    Hide filtered
                  </Button>
                </ActionsOfDataTable>
              ) : null}
              {renderResults ? (
                renderResults(countOfFilteredVariants)
              ) : (
                <ResultsOfDataTable
                  countOfItems={countOfFilteredVariants}
                  countOfTotalItems={variants.length}
                  label="variants shown"
                />
              )}
              <ViewOfDataTable
                ariaLabelOfTable={`${title} variants`}
                classNameOfColumn={(idOfColumn) => CLASS_OF_TABLE_COLUMN[idOfColumn] ?? ""}
                emptyState={
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    {messageOfEmptyState}
                  </p>
                }
                minimumWidthOfTable="min-w-232"
                responsiveMode="horizontal-scroll"
                table={table}
              />
              <PaginationOfDataTable table={table} />
              {footer}
            </>
          );
        }}
      </DataTable>
    </Section>
  );
};

export { TableOfVariants };
export type { PropsOfTableOfVariants };
