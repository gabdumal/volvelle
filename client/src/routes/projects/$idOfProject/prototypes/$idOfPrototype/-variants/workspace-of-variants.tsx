import { IconEyeOff } from "@tabler/icons-react";
import { type ReactElement, type ReactNode, useMemo } from "react";

import type {
  OptionCategoryOfPrototype_Serialize,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import { useUpdateActivationMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import {
  type IncludeColumnOfVariant,
  createColumnsOfVariant,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/columns-of-variant";
import { useStateOfVariantWorkspace } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/state-of-variant-workspace";
import { useVariantActivationDraft } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/use-variant-activation-draft";
import { ActionsOfDataTable } from "@/shared/components/collections/data-table/controls/actions-of-data-table";
import { ButtonToClearFiltersOfDataTable } from "@/shared/components/collections/data-table/controls/button-to-clear-filters-of-data-table";
import { FiltersOfDataTable } from "@/shared/components/collections/data-table/controls/filters-of-data-table";
import { PaginationOfDataTable } from "@/shared/components/collections/data-table/controls/pagination-of-data-table";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { SelectForDataTableFilter } from "@/shared/components/collections/data-table/controls/select-for-data-table-filter";
import { ToolbarOfDataTable } from "@/shared/components/collections/data-table/controls/toolbar-of-data-table";
import { DataTable } from "@/shared/components/collections/data-table/core/data-table";
import { StickyFooterOfDataTable } from "@/shared/components/collections/data-table/layout/sticky-footer-of-data-table";
import { ViewOfDataTable } from "@/shared/components/collections/data-table/views/view-of-data-table";
import { EmptyStateForFilters } from "@/shared/components/collections/empty-state-for-filters";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { Section } from "@/shared/components/layout/section";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

type VariantsForWorkspace = readonly [VariantInPrototypeList, ...VariantInPrototypeList[]];

const LENGTH_OF_EMPTY_COLLECTION = 0;
const COUNT_FOR_SINGULAR_CHANGE_LABEL = 1;

const OPTIONS_OF_ORIGIN_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "No matching Origin", value: "unmatched" },
];

const OPTIONS_OF_STATUS_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All variants", value: "all" },
  { label: "Included", value: "included" },
  { label: "Hidden", value: "hidden" },
];

interface PropsOfTableOfVariants {
  actionsOfSection?: ReactNode;
  categoriesOfOptions: readonly OptionCategoryOfPrototype_Serialize[];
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
  renderResults?: (countOfFilteredVariants: number) => ReactNode;
  title: string;
  variants: readonly VariantInPrototypeList[];
}

const CLASS_OF_TABLE_COLUMN: Readonly<Record<string, string>> = {
  include: "w-28 text-right",
  name: "min-w-52 whitespace-normal",
  options: "min-w-72 whitespace-normal",
  origins: "min-w-52 whitespace-normal",
};

const TableOfVariants = ({
  actionsOfSection,
  categoriesOfOptions,
  description,
  emptyStateWhenNoData,
  footer,
  idOfProject,
  idOfPrototype,
  include,
  onBulkActivationChange,
  renderResults,
  title,
  variants,
}: PropsOfTableOfVariants) => {
  const optionsOfOptionFilter = useMemo(
    () => [
      { label: "All Option Items", value: "all" },
      ...categoriesOfOptions.flatMap((category) =>
        category.items.map((item) => ({
          label: `${category.heading}: ${item.headingsOfMenu.join(" / ")}`,
          value: item.id,
        })),
      ),
    ],
    [categoriesOfOptions],
  );
  const dataOfTable = useMemo(() => [...variants], [variants]);
  const columns = useMemo(
    () => createColumnsOfVariant({ categoriesOfOptions, idOfProject, idOfPrototype, include }),
    [categoriesOfOptions, idOfProject, idOfPrototype, include],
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
          "filterForOptionItemOfVariant",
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
                    ariaLabel="Filter by selected Option Item"
                    idOfColumn="filterForOptionItemOfVariant"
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

interface PropsOfTableOfActiveVariants {
  categoriesOfOptions: readonly OptionCategoryOfPrototype_Serialize[];
  countOfTotalVariants: number;
  idOfProject: string;
  idOfPrototype: string;
  variants: readonly VariantInPrototypeList[];
}

const EmptyStateOfIncludedVariants = () => {
  const { setViewOfVariantWorkspace } = useStateOfVariantWorkspace();

  return (
    <EmptyState
      appearance="dashed"
      description="All generated variants are hidden. Include some on the “Manage” tab."
      headingLevel="h3"
      icon={<IconEyeOff />}
      title="No variants included"
      tone="neutral"
    >
      <Button
        onClick={() => {
          setViewOfVariantWorkspace("manage");
        }}
        size="sm"
        variant="outline"
      >
        Manage variants
      </Button>
    </EmptyState>
  );
};

const TableOfActiveVariants = ({
  categoriesOfOptions,
  countOfTotalVariants,
  idOfProject,
  idOfPrototype,
  variants,
}: PropsOfTableOfActiveVariants) => {
  const countOfHiddenVariants = countOfTotalVariants - variants.length;

  return (
    <TableOfVariants
      categoriesOfOptions={categoriesOfOptions}
      description="Recommended variants."
      emptyStateWhenNoData={<EmptyStateOfIncludedVariants />}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      renderResults={(countOfFilteredVariants) => (
        <div className="flex flex-wrap items-center gap-2">
          <ResultsOfDataTable
            countOfItems={countOfFilteredVariants}
            label={`of ${variants.length} included`}
          />
          <span className="text-xs text-muted-foreground tabular-nums">
            · {countOfHiddenVariants} hidden · {countOfTotalVariants} generated
          </span>
        </div>
      )}
      title="Included variants"
      variants={variants}
    />
  );
};

interface PropsOfPanelForVariantManagement {
  categoriesOfOptions: readonly OptionCategoryOfPrototype_Serialize[];
  draft: ReturnType<typeof useVariantActivationDraft>;
  idOfProject: string;
  idOfPrototype: string;
}

const PanelForVariantManagement = ({
  categoriesOfOptions,
  draft,
  idOfProject,
  idOfPrototype,
}: PropsOfPanelForVariantManagement) => {
  const mutation = useUpdateActivationMutationOfVariant();

  const handleDiscard = (): void => {
    mutation.reset();
    draft.discardChanges();
  };

  const handleActivationChange = (idOfVariant: string, isActive: boolean): void => {
    mutation.reset();
    draft.setActivationOfVariant(idOfVariant, isActive);
  };

  const handleBulkActivationChange = (
    variantsAfterFiltering: Parameters<typeof draft.setActivationOfVariants>[0],
    isActive: boolean,
  ): void => {
    mutation.reset();
    draft.setActivationOfVariants(variantsAfterFiltering, isActive);
  };

  const handleApply = (): void => {
    mutation
      .mutateAsync({ idOfPrototype, updates: draft.updatesOfActivation })
      .then(draft.applySavedChanges)
      .catch(() => {
        // Keep staged changes visible and show the mutation error below the table.
      });
  };

  return (
    <TableOfVariants
      actionsOfSection={
        <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
          <Badge variant="secondary">
            {draft.countsOfActivation.countOfIncludedVariants} included
          </Badge>
          <Badge variant="secondary">{draft.countsOfActivation.countOfHiddenVariants} hidden</Badge>
        </div>
      }
      categoriesOfOptions={categoriesOfOptions}
      description="Choose which variants are rec&shy;om&shy;mended."
      footer={
        <>
          {mutation.error === null ? null : (
            <ErrorAlert
              description="The variant activation changes could not be saved."
              error={mutation.error}
              title="Could not apply changes"
            />
          )}
          <StickyFooterOfDataTable>
            <p
              aria-atomic="true"
              aria-live="polite"
              className="text-xs text-muted-foreground tabular-nums"
              role="status"
            >
              {draft.updatesOfActivation.length} unsaved{" "}
              {draft.updatesOfActivation.length === COUNT_FOR_SINGULAR_CHANGE_LABEL
                ? "change"
                : "changes"}
            </p>
            <div className="flex items-center gap-2">
              <Button disabled={mutation.isPending} onClick={handleDiscard} variant="outline">
                Discard changes
              </Button>
              <Button
                disabled={
                  draft.updatesOfActivation.length === LENGTH_OF_EMPTY_COLLECTION ||
                  mutation.isPending
                }
                onClick={handleApply}
              >
                {mutation.isPending ? "Applying…" : "Apply changes"}
              </Button>
            </div>
          </StickyFooterOfDataTable>
        </>
      }
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      include={{ disabled: mutation.isPending, onChange: handleActivationChange }}
      onBulkActivationChange={handleBulkActivationChange}
      title="Manage variants"
      variants={draft.variantsWithActivation}
    />
  );
};

interface PropsOfWorkspaceOfVariants {
  categoriesOfOptions: readonly OptionCategoryOfPrototype_Serialize[];
  idOfProject: string;
  idOfPrototype: string;
  variants: VariantsForWorkspace;
}

const WorkspaceOfVariants = ({
  categoriesOfOptions,
  idOfProject,
  idOfPrototype,
  variants,
}: PropsOfWorkspaceOfVariants) => {
  const draft = useVariantActivationDraft({ variants });
  const { setViewOfVariantWorkspace, viewOfVariantWorkspace } = useStateOfVariantWorkspace();

  const handleViewChange = (value: string): void => {
    if (value === "included" || value === "manage") {
      setViewOfVariantWorkspace(value);
    }
  };

  return (
    <div className="grid min-w-0 gap-4">
      <Tabs
        className="w-full min-w-0"
        onValueChange={handleViewChange}
        value={viewOfVariantWorkspace}
      >
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="included">Included</TabsTrigger>
          <TabsTrigger value="manage">Manage</TabsTrigger>
        </TabsList>
        <div className="pt-1">
          <TabsContent className="w-full min-w-0" value="included">
            <TableOfActiveVariants
              categoriesOfOptions={categoriesOfOptions}
              countOfTotalVariants={variants.length}
              idOfProject={idOfProject}
              idOfPrototype={idOfPrototype}
              variants={variants.filter((variant) => variant.isActive)}
            />
          </TabsContent>
          <TabsContent className="w-full min-w-0" value="manage">
            <PanelForVariantManagement
              categoriesOfOptions={categoriesOfOptions}
              draft={draft}
              idOfProject={idOfProject}
              idOfPrototype={idOfPrototype}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
};

export { WorkspaceOfVariants };
export type { VariantsForWorkspace };
