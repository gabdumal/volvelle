import type { StateOfVariantActivationDraft } from "@/features/variants/hooks/use-variant-activation-draft";

import { useUpdateActivationMutationOfVariant } from "@/features/variants/api/mutations-of-variant";
import { TableOfVariants } from "@/features/variants/components/table-of-variants";
import { StickyFooterOfDataTable } from "@/shared/components/collections/data-table/layout/sticky-footer-of-data-table";
import { AlertForError } from "@/shared/components/feedback/alert-for-error";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPanelForVariantManagement {
  draft: StateOfVariantActivationDraft;
  idOfProject: string;
  idOfPrototype: string;
}

const LENGTH_OF_EMPTY_COLLECTION = 0;
const COUNT_FOR_SINGULAR_CHANGE_LABEL = 1;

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
            <AlertForError
              error={mutation.error}
              fallbackDescription="The variant activation changes could not be saved."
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

export { PanelForVariantManagement };
