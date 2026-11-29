import { type ReactNode, useMemo } from "react";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/ui/select-with-label";

import {
  type IncludeColumnOfVariant,
  createColumnsOfVariant,
} from "@/features/variants/tables/columns-of-variant";
import {
  DataTable,
  DataTableClearFilters,
  DataTableFilterSelect,
  DataTableFilters,
  DataTablePagination,
  DataTableResults,
  DataTableToolbar,
  DataTableView,
} from "@/shared/components/collections/data-table";
import { Section } from "@/shared/components/layout/section";

interface PropsOfVariantsTable {
  description: string;
  emptyMessage: string;
  include?: IncludeColumnOfVariant;
  onSelectVariant: (variant: DtoOfVariant) => void;
  optionFilterLabel?: string;
  originFilterOptions: readonly OptionOfSelectWithLabel[];
  renderAfterTable?: () => ReactNode;
  renderResults?: (filteredCount: number) => ReactNode;
  renderTableActions?: (filteredVariants: readonly DtoOfVariant[]) => ReactNode;
  sectionActions?: ReactNode;
  showStatusFilter?: boolean;
  statusFilterOptions?: readonly OptionOfSelectWithLabel[];
  title: string;
  variants: readonly DtoOfVariant[];
}

const TABLE_COLUMN_CLASS: Readonly<Record<string, string>> = {
  include: "w-28 text-right",
  name: "min-w-52 whitespace-normal",
  options: "min-w-72 whitespace-normal",
  origins: "min-w-52 whitespace-normal",
};

const VariantsTable = ({
  description,
  emptyMessage,
  include,
  onSelectVariant,
  optionFilterLabel = "Filter by effective option",
  originFilterOptions,
  renderAfterTable,
  renderResults,
  renderTableActions,
  sectionActions,
  showStatusFilter = false,
  statusFilterOptions,
  title,
  variants,
}: PropsOfVariantsTable) => {
  const availableOptions = useMemo(
    () =>
      Array.from(new Set(variants.flatMap((variant) => variant.effectiveOptions))).sort(
        (left, right) => left.localeCompare(right),
      ),
    [variants],
  );
  const optionFilterOptions = useMemo(
    () => [
      { label: "All options", value: "all" },
      ...availableOptions.map((option) => ({ label: option, value: option })),
    ],
    [availableOptions],
  );
  const tableData = useMemo(() => [...variants], [variants]);
  const columns = useMemo(
    () => createColumnsOfVariant({ include, onSelectVariant }),
    [include, onSelectVariant],
  );

  return (
    <Section actions={sectionActions} subtitle={description} title={title} variant="data-table">
      <DataTable
        columns={columns}
        data={tableData}
        getRowId={(variant) => variant.id}
        hiddenColumnIds={["search", "originFilter", "optionFilter", "statusFilter"]}
        pageSize={20}
      >
        {(table) => {
          const filteredVariants = table.getFilteredRowModel().rows.map((row) => row.original);
          const filteredCount = filteredVariants.length;

          return (
            <>
              <DataTableToolbar
                searchLabel="Search variants"
                searchPlaceholder="Search names and option settings…"
                table={table}
              >
                <DataTableFilters>
                  {showStatusFilter && statusFilterOptions ? (
                    <DataTableFilterSelect
                      ariaLabel="Filter by inclusion status"
                      columnId="statusFilter"
                      options={statusFilterOptions}
                      table={table}
                    />
                  ) : null}
                  <DataTableFilterSelect
                    ariaLabel="Filter by origin"
                    columnId="originFilter"
                    options={originFilterOptions}
                    table={table}
                  />
                  <DataTableFilterSelect
                    ariaLabel={optionFilterLabel}
                    columnId="optionFilter"
                    options={optionFilterOptions}
                    table={table}
                  />
                  <DataTableClearFilters table={table} />
                </DataTableFilters>
              </DataTableToolbar>

              {renderTableActions ? renderTableActions(filteredVariants) : null}
              {renderResults ? (
                renderResults(filteredCount)
              ) : (
                <DataTableResults
                  count={filteredCount}
                  label="variants shown"
                  totalCount={variants.length}
                />
              )}
              <DataTableView
                columnClassName={(columnId) => TABLE_COLUMN_CLASS[columnId] ?? ""}
                emptyState={
                  <p className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>
                }
                minTableWidth="min-w-[58rem]"
                responsiveMode="horizontal-scroll"
                table={table}
              />
              <DataTablePagination table={table} />
              {renderAfterTable ? renderAfterTable() : null}
            </>
          );
        }}
      </DataTable>
    </Section>
  );
};

export { VariantsTable };
export type { PropsOfVariantsTable };
