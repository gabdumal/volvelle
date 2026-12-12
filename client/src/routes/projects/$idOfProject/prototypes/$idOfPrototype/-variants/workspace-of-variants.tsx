import { IconEyeOff } from "@tabler/icons-react";

import type {
  OptionOfPrototype_Serialize,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

import { useUpdateActivationMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import { useStateOfVariantWorkspace } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/state-of-variant-workspace";
import { useVariantActivationDraft } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/use-variant-activation-draft";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { StickyFooterOfDataTable } from "@/shared/components/collections/data-table/layout/sticky-footer-of-data-table";
import { Feedback } from "@/shared/components/feedback/feedback";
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
    <Feedback
      assertive={false}
      border="dashed"
      description="All generated variants are hidden."
      headingLevel="h3"
      icon={<IconEyeOff />}
      title="No variants included"
      tone="muted"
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
    </Feedback>
  );
};

interface PropsOfSectionOfIncludedVariants {
  countOfTotalVariants: number;
  idOfProject: string;
  idOfPrototype: string;
  options: readonly OptionOfPrototype_Serialize[];
  variants: readonly VariantInPrototypeList[];
}

const SectionOfIncludedVariants = ({
  countOfTotalVariants,
  idOfProject,
  idOfPrototype,
  options,
  variants,
}: PropsOfSectionOfIncludedVariants) => {
  const countOfHiddenVariants = countOfTotalVariants - variants.length;

  return (
    <SectionOfTableOfVariants
      description="Recommended variants."
      emptyStateWhenNoData={<EmptyStateForIncludedVariants />}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      options={options}
      renderResults={(countOfFilteredVariants) => (
        <div className="flex flex-wrap items-center gap-2">
          <ResultsOfDataTable
            countOfItems={countOfFilteredVariants}
            label={
              <>
                of <span className="tabular-nums">{variants.length}</span> included
              </>
            }
          />
          <span className="text-xs text-muted-foreground">
            · <span className="tabular-nums">{countOfHiddenVariants}</span> hidden ·{" "}
            <span className="tabular-nums">{countOfTotalVariants}</span> generated
          </span>
        </div>
      )}
      title="Included variants"
      variants={variants}
    />
  );
};

interface PropsOfSectionOfVariantManagement {
  draft: ReturnType<typeof useVariantActivationDraft>;
  idOfProject: string;
  idOfPrototype: string;
  options: readonly OptionOfPrototype_Serialize[];
}

const SectionOfVariantManagement = ({
  draft,
  idOfProject,
  idOfPrototype,
  options,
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
    mutation.mutate(
      { idOfPrototype, updates: draft.updatesOfActivation },
      { onSuccess: draft.applySavedChanges },
    );
  };

  return (
    <SectionOfTableOfVariants
      actions={
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="secondary">
            <span className="tabular-nums">{draft.countsOfActivation.countOfIncludedVariants}</span>{" "}
            included
          </Badge>
          <Badge variant="secondary">
            <span className="tabular-nums">{draft.countsOfActivation.countOfHiddenVariants}</span>{" "}
            hidden
          </Badge>
        </div>
      }
      description="Choose which variants are rec&shy;om&shy;mended."
      footer={
        <>
          {mutation.error === null ? null : (
            <Feedback
              assertive
              border="simple"
              description="The variant activation changes could not be saved."
              error={mutation.error}
              headingLevel="h3"
              title="Could not apply changes"
              tone="destructive"
            />
          )}

          <StickyFooterOfDataTable>
            <p
              aria-atomic="true"
              aria-live="polite"
              className="text-xs text-muted-foreground"
              role="status"
            >
              <span className="tabular-nums">{draft.updatesOfActivation.length}</span> unsaved{" "}
              {draft.updatesOfActivation.length === COUNT_FOR_SINGULAR_CHANGE_LABEL
                ? "change"
                : "changes"}
            </p>

            <ContainerOfPills display="grid">
              <Button
                disabled={mutation.isPending}
                onClick={handleDiscard}
                size="sm"
                variant="secondary"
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
      options={options}
      title="Manage variants"
      variants={draft.variantsWithActivation}
    />
  );
};

interface PropsOfWorkspaceOfVariants {
  idOfProject: string;
  idOfPrototype: string;
  options: readonly OptionOfPrototype_Serialize[];
  variants: VariantsForWorkspace;
}

const WorkspaceOfVariants = ({
  idOfProject,
  idOfPrototype,
  options,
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
            countOfTotalVariants={variants.length}
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
            options={options}
            variants={variants.filter((variant) => variant.isActive)}
          />
        </TabsContent>

        <TabsContent value="manage">
          <SectionOfVariantManagement
            draft={draft}
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
            options={options}
          />
        </TabsContent>
      </>
    </Tabs>
  );
};

export { WorkspaceOfVariants };
export type { VariantsForWorkspace };
