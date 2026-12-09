import { IconEyeOff } from "@tabler/icons-react";

import type {
  OptionCategoryOfPrototype_Serialize,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

import { useUpdateActivationMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import { useStateOfVariantWorkspace } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/state-of-variant-workspace";
import { useVariantActivationDraft } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/use-variant-activation-draft";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { StickyFooterOfDataTable } from "@/shared/components/collections/data-table/layout/sticky-footer-of-data-table";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

import {
  LENGTH_OF_EMPTY_COLLECTION,
  SectionOfTableOfVariants,
} from "./section-of-table-of-variants";

type VariantsForWorkspace = readonly [VariantInPrototypeList, ...VariantInPrototypeList[]];

const COUNT_FOR_SINGULAR_CHANGE_LABEL = 1;

const EmptyStateForIncludedVariants = () => {
  const { setViewOfVariantWorkspace } = useStateOfVariantWorkspace();

  return (
    <EmptyState
      appearance="dashed"
      description="All generated variants are hidden."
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

interface PropsOfSectionOfIncludedVariants {
  categoriesOfOptions: readonly OptionCategoryOfPrototype_Serialize[];
  countOfTotalVariants: number;
  idOfProject: string;
  idOfPrototype: string;
  variants: readonly VariantInPrototypeList[];
}

const SectionOfIncludedVariants = ({
  categoriesOfOptions,
  countOfTotalVariants,
  idOfProject,
  idOfPrototype,
  variants,
}: PropsOfSectionOfIncludedVariants) => {
  const countOfHiddenVariants = countOfTotalVariants - variants.length;

  return (
    <SectionOfTableOfVariants
      categoriesOfOptions={categoriesOfOptions}
      description="Recommended variants."
      emptyStateWhenNoData={<EmptyStateForIncludedVariants />}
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

interface PropsOfSectionOfVariantManagement {
  categoriesOfOptions: readonly OptionCategoryOfPrototype_Serialize[];
  draft: ReturnType<typeof useVariantActivationDraft>;
  idOfProject: string;
  idOfPrototype: string;
}

const SectionOfVariantManagement = ({
  categoriesOfOptions,
  draft,
  idOfProject,
  idOfPrototype,
}: PropsOfSectionOfVariantManagement) => {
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
    <SectionOfTableOfVariants
      actions={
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

            <ContainerOfPills display="grid">
              <Button
                disabled={mutation.isPending}
                onClick={handleDiscard}
                size="sm"
                variant="outline"
              >
                Discard changes
              </Button>

              <Button
                disabled={
                  draft.updatesOfActivation.length === LENGTH_OF_EMPTY_COLLECTION ||
                  mutation.isPending
                }
                onClick={handleApply}
                size="sm"
              >
                {mutation.isPending ? "Applying…" : "Apply changes"}
              </Button>
            </ContainerOfPills>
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
    <Tabs className="gap-3" onValueChange={handleViewChange} value={viewOfVariantWorkspace}>
      <TabsList className="max-w-full overflow-x-auto">
        <TabsTrigger value="included">Included</TabsTrigger>
        <TabsTrigger value="manage">Manage</TabsTrigger>
      </TabsList>

      <>
        <TabsContent value="included">
          <SectionOfIncludedVariants
            categoriesOfOptions={categoriesOfOptions}
            countOfTotalVariants={variants.length}
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
            variants={variants.filter((variant) => variant.isActive)}
          />
        </TabsContent>

        <TabsContent value="manage">
          <SectionOfVariantManagement
            categoriesOfOptions={categoriesOfOptions}
            draft={draft}
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
          />
        </TabsContent>
      </>
    </Tabs>
  );
};

export { WorkspaceOfVariants };
export type { VariantsForWorkspace };
