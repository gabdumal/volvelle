import { type ReactElement, type ReactNode, useMemo } from "react";

import type {
  OptionOfPrototype_Serialize,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import {
  type IncludeColumnOfVariant,
  createColumnsOfVariant,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/columns-of-variant";
import { ButtonToClearFiltersOfDataTable } from "@/shared/components/collections/data-table/controls/button-to-clear-filters-of-data-table";
import { FiltersOfDataTable } from "@/shared/components/collections/data-table/controls/filters-of-data-table";
import { PaginationOfDataTable } from "@/shared/components/collections/data-table/controls/pagination-of-data-table";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { SelectForDataTableFilter } from "@/shared/components/collections/data-table/controls/select-for-data-table-filter";
import { ToolbarOfDataTable } from "@/shared/components/collections/data-table/controls/toolbar-of-data-table";
import { DataTable } from "@/shared/components/collections/data-table/core/data-table";
import { ViewOfDataTable } from "@/shared/components/collections/data-table/views/view-of-data-table";
import { EmptyStateForFilters } from "@/shared/components/collections/empty-state-for-filters";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";

const LENGTH_OF_EMPTY_COLLECTION = 0;

const OPTIONS_OF_ORIGIN_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "No matching origin", value: "unmatched" },
];

const OPTIONS_OF_STATUS_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All variants", value: "all" },
  { label: "Included", value: "included" },
  { label: "Hidden", value: "hidden" },
];

interface PropsOfSectionOfTableOfVariants {
  actions?: ReactNode;
  description: string;
  emptyStateWhenNoData?: ReactElement;
  footer?: ReactNode;
  idOfProject: string;
  idOfPrototype: string;
  include?: IncludeColumnOfVariant;
  onBulkActivationChange?: (
    variantsAfterFiltering: readonly VariantInPrototypeList[],
    isActive: boolean,
  ) => void;
  options: readonly OptionOfPrototype_Serialize[];
  renderResults?: (countOfFilteredVariants: number) => ReactNode;
  title: string;
  variants: readonly VariantInPrototypeList[];
}

const CLASS_OF_TABLE_COLUMN: Readonly<Record<string, string>> = {
  include: "place-items-center",
  name: "min-w-52 whitespace-normal",
  options: "min-w-72 whitespace-normal",
  origins: "min-w-52 whitespace-normal",
};

const SectionOfTableOfVariants = ({
  actions,
  description,
  emptyStateWhenNoData,
  footer,
  idOfProject,
  idOfPrototype,
  include,
  onBulkActivationChange,
  options,
  renderResults,
  title,
  variants,
}: PropsOfSectionOfTableOfVariants) => {
  const optionsOfOptionFilter = useMemo(
    () => [
      { label: "All option items", value: "all" },
      ...options.flatMap((option) =>
        option.items.map((item) => ({
          label: `${option.name}: ${item.name}`,
          value: item.id,
        })),
      ),
    ],
    [options],
  );
  const dataOfTable = useMemo(() => [...variants], [variants]);
  const columns = useMemo(
    () => createColumnsOfVariant({ idOfProject, idOfPrototype, include, options }),
    [options, idOfProject, idOfPrototype, include],
  );

  return (
    <Section headingLevel="h3" pills={actions} subtitle={description} title={title}>
      <DataTable
        columns={columns}
        data={dataOfTable}
        getRowId={(variant) => variant.id}
        idsOfHiddenColumns={[
          "search",
          "filterForOriginOfVariant",
          "filterForOptionItemOfVariant",
          "filterForStatusOfVariant",
        ]}
        sizeOfPage={20}
        sortingOfInitialState={[
          { desc: false, id: "origins" },
          { desc: false, id: "name" },
        ]}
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
                    ariaLabel="Filter by option item"
                    idOfColumn="filterForOptionItemOfVariant"
                    options={optionsOfOptionFilter}
                    table={table}
                  />
                  <ButtonToClearFiltersOfDataTable table={table} />
                </FiltersOfDataTable>
              </ToolbarOfDataTable>

              {include && onBulkActivationChange ? (
                <ContainerOfPills display="grid">
                  <Button
                    disabled={areBulkActionsDisabled}
                    onClick={() => {
                      onBulkActivationChange(variantsAfterFiltering, true);
                    }}
                    size="sm"
                    variant="secondary"
                  >
                    Include filtered
                  </Button>
                  <Button
                    disabled={areBulkActionsDisabled}
                    onClick={() => {
                      onBulkActivationChange(variantsAfterFiltering, false);
                    }}
                    size="sm"
                    variant="secondary"
                  >
                    Hide filtered
                  </Button>
                </ContainerOfPills>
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
                  variants.length === LENGTH_OF_EMPTY_COLLECTION &&
                  typeof emptyStateWhenNoData !== "undefined" ? (
                    emptyStateWhenNoData
                  ) : (
                    <EmptyStateForFilters headingLevel="h3" nameOfEntity="variants" />
                  )
                }
                minimumWidthOfTable="min-w-96"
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

export { SectionOfTableOfVariants, LENGTH_OF_EMPTY_COLLECTION };
export type { PropsOfSectionOfTableOfVariants };
