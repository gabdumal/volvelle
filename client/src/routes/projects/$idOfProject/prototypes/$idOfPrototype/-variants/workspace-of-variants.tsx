import { type ReactNode, useMemo } from "react";

import type {
  DtoOfCatalogueOfVariants,
  DtoOfVariant,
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
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { Section } from "@/shared/components/layout/section";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { EMPTY } from "@/shared/lib/utils";

const LENGTH_OF_EMPTY_COLLECTION = 0;
const COUNT_FOR_SINGULAR_CHANGE_LABEL = 1;

const OPTIONS_OF_ORIGIN_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "Option combinations", value: "cartesian" },
];

const OPTIONS_OF_STATUS_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All variants", value: "all" },
  { label: "Included", value: "included" },
  { label: "Hidden", value: "hidden" },
];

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
  countOfTotalVariants: number;
  idOfProject: string;
  idOfPrototype: string;
  variants: readonly DtoOfVariant[];
}

const TableOfActiveVariants = ({
  countOfTotalVariants,
  idOfProject,
  idOfPrototype,
  variants,
}: PropsOfTableOfActiveVariants) => {
  const countOfHiddenVariants = countOfTotalVariants - variants.length;
  const messageOfEmptyState =
    variants.length === EMPTY
      ? "No variants are currently included. Use the “manage variants” tab " +
        "to include a configuration."
      : "No included variants match these filters.";

  return (
    <TableOfVariants
      description="Recommended variants."
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      messageOfEmptyState={messageOfEmptyState}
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
  draft: ReturnType<typeof useVariantActivationDraft>;
  idOfProject: string;
  idOfPrototype: string;
}

const PanelForVariantManagement = ({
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
      .then(draft.applySavedCatalogue)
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
      messageOfEmptyState="No variants match these filters."
      onBulkActivationChange={handleBulkActivationChange}
      title="Manage variants"
      variants={draft.variantsWithActivation}
    />
  );
};

interface PropsOfWorkspaceOfVariants {
  catalogue: DtoOfCatalogueOfVariants;
  idOfProject: string;
  idOfPrototype: string;
  onRetry: () => void;
  refreshError: Error | null;
}

const WorkspaceOfVariants = ({
  catalogue,
  idOfProject,
  idOfPrototype,
  onRetry,
  refreshError,
}: PropsOfWorkspaceOfVariants) => {
  const draft = useVariantActivationDraft({ variants: catalogue.variants });
  const { setViewOfVariantWorkspace, viewOfVariantWorkspace } = useStateOfVariantWorkspace();

  const handleViewChange = (value: string): void => {
    if (value === "included" || value === "manage") {
      setViewOfVariantWorkspace(value);
    }
  };

  return (
    <div className="grid min-w-0 gap-4">
      {refreshError === null ? null : (
        <ErrorAlert
          actions={
            <Button onClick={onRetry} size="sm" variant="outline">
              Try again
            </Button>
          }
          className="flex flex-wrap items-center justify-between gap-3 pr-4"
          description="Showing the last available catalogue."
          error={refreshError}
          title="Could not refresh the variant catalogue"
        />
      )}
      <Tabs
        className="w-full min-w-0"
        onValueChange={handleViewChange}
        value={viewOfVariantWorkspace}
      >
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="included">Included</TabsTrigger>
          <TabsTrigger value="manage">Manage variants</TabsTrigger>
        </TabsList>
        <TabsContent className="w-full min-w-0 pt-3" value="included">
          <TableOfActiveVariants
            countOfTotalVariants={catalogue.variants.length}
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
            variants={catalogue.variants.filter((variant) => variant.isActive)}
          />
        </TabsContent>
        <TabsContent className="w-full min-w-0 pt-3" value="manage">
          <PanelForVariantManagement
            draft={draft}
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export { WorkspaceOfVariants };
