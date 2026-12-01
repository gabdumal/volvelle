import { type ReactNode, useMemo } from "react";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import {
  type IncludeColumnOfVariant,
  createColumnsOfVariant,
} from "@/features/variants/tables/columns-of-variant";
import {
  ButtonToClearFiltersOfDataTable,
  DataTable,
  FiltersOfDataTable,
  PaginationOfDataTable,
  ResultsOfDataTable,
  SelectForDataTableFilter,
  ToolbarOfDataTable,
  ViewOfDataTable,
} from "@/shared/components/collections/data-table";
import { Section } from "@/shared/components/layout/section";

interface PropsOfTableOfVariants {
  actionsOfSection?: ReactNode;
  description: string;
  idOfProject: string;
  idOfPrototype: string;
  include?: IncludeColumnOfVariant;
  labelOfOptionFilter?: string;
  messageOfEmptyState: string;
  optionsOfOriginFilter: readonly OptionOfSelectWithLabel[];
  optionsOfStatusFilter?: readonly OptionOfSelectWithLabel[];
  renderActionsOfTable?: (variantsAfterFiltering: readonly DtoOfVariant[]) => ReactNode;
  renderAfterTable?: () => ReactNode;
  renderResults?: (countOfFilteredVariants: number) => ReactNode;
  showStatusFilter?: boolean;
  title: string;
  variants: readonly DtoOfVariant[];
}

const CLASS_OF_TABLE_COLUMN: Readonly<Record<string, string>> = {
  include: "w-28 text-right",
  name: "min-w-52 whitespace-normal",
  options: "min-w-72 whitespace-normal",
  origins: "min-w-52 whitespace-normal",
};

const TableOfVariants = ({
  actionsOfSection,
  description,
  idOfProject,
  idOfPrototype,
  include,
  labelOfOptionFilter = "Filter by option in effect",
  messageOfEmptyState,
  optionsOfOriginFilter,
  optionsOfStatusFilter,
  renderActionsOfTable,
  renderAfterTable,
  renderResults,
  showStatusFilter = false,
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

          return (
            <>
              <ToolbarOfDataTable labelForSearch="Search variants" table={table}>
                <FiltersOfDataTable>
                  {showStatusFilter && optionsOfStatusFilter ? (
                    <SelectForDataTableFilter
                      ariaLabel="Filter by inclusion status"
                      idOfColumn="filterForStatusOfVariant"
                      options={optionsOfStatusFilter}
                      table={table}
                    />
                  ) : null}
                  <SelectForDataTableFilter
                    ariaLabel="Filter by origin"
                    idOfColumn="filterForOriginOfVariant"
                    options={optionsOfOriginFilter}
                    table={table}
                  />
                  <SelectForDataTableFilter
                    ariaLabel={labelOfOptionFilter}
                    idOfColumn="filterForOptionsInEffectOfVariant"
                    options={optionsOfOptionFilter}
                    table={table}
                  />
                  <ButtonToClearFiltersOfDataTable table={table} />
                </FiltersOfDataTable>
              </ToolbarOfDataTable>

              {renderActionsOfTable ? renderActionsOfTable(variantsAfterFiltering) : null}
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
              {renderAfterTable ? renderAfterTable() : null}
            </>
          );
        }}
      </DataTable>
    </Section>
  );
};

export { TableOfVariants };
export type { PropsOfTableOfVariants };
