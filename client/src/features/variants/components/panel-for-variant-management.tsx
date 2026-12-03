import { type Dispatch, type SetStateAction, useMemo } from "react";

import type { ActivationByIdOfVariant } from "@/features/variants/state/state-of-variant-workspace";
import type {
  DtoOfCatalogueOfVariants,
  DtoOfVariant,
} from "@/shared/api/generated/variants/commands";

import { useUpdateActivationMutationOfVariant } from "@/features/variants/api/mutations-of-variant";
import { TableOfVariants } from "@/features/variants/components/table-of-variants";
import {
  OPTIONS_OF_ORIGIN_FILTER,
  OPTIONS_OF_STATUS_FILTER,
} from "@/features/variants/options-of-variant-filter";
import {
  countActivationStates,
  createActivationUpdates,
} from "@/features/variants/utilities-of-variant";
import {
  ActionsOfDataTable,
  StickyFooterOfDataTable,
} from "@/shared/components/collections/data-table";
import { AlertForError } from "@/shared/components/feedback/alert-for-error";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPanelForVariantManagement {
  activationByIdOfVariant: Readonly<ActivationByIdOfVariant>;
  idOfProject: string;
  idOfPrototype: string;
  onActivationByIdChange: Dispatch<SetStateAction<ActivationByIdOfVariant>>;
  onCancel: () => void;
  onSuccess: (catalogue: DtoOfCatalogueOfVariants) => void;
  variants: readonly DtoOfVariant[];
}

const LENGTH_OF_EMPTY_COLLECTION = 0;
const COUNT_FOR_SINGULAR_CHANGE_LABEL = 1;

const PanelForVariantManagement = ({
  activationByIdOfVariant,
  idOfProject,
  idOfPrototype,
  onActivationByIdChange,
  onCancel,
  onSuccess,
  variants,
}: PropsOfPanelForVariantManagement) => {
  const mutation = useUpdateActivationMutationOfVariant();
  const variantsOfTable = useMemo(
    () =>
      variants.map((variant) => ({
        ...variant,
        isActive: activationByIdOfVariant[variant.id] ?? variant.isActive,
      })),
    [activationByIdOfVariant, variants],
  );
  const countsOfActivation = useMemo(
    () => countActivationStates(variants, activationByIdOfVariant),
    [activationByIdOfVariant, variants],
  );
  const updatesOfActivation = useMemo(
    () => createActivationUpdates(variants, activationByIdOfVariant),
    [activationByIdOfVariant, variants],
  );

  const setActivationOfVisibleVariants = (
    variantsAfterFiltering: readonly DtoOfVariant[],
    isActive: boolean,
  ): void => {
    mutation.reset();
    onActivationByIdChange((current) => {
      const next = { ...current };
      for (const variant of variantsAfterFiltering) {
        next[variant.id] = isActive;
      }
      return next;
    });
  };

  const handleCancel = (): void => {
    mutation.reset();
    onCancel();
  };

  const handleActivationChange = (idOfVariant: string, isActive: boolean): void => {
    mutation.reset();
    onActivationByIdChange((current) => ({ ...current, [idOfVariant]: isActive }));
  };

  const handleApply = (): void => {
    mutation
      .mutateAsync({ idOfPrototype, updates: updatesOfActivation })
      .then(onSuccess)
      .catch(() => {
        // Keep staged changes visible and show the mutation error below the table.
      });
  };

  return (
    <TableOfVariants
      actionsOfSection={
        <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
          <Badge variant="secondary">{countsOfActivation.countOfIncludedVariants} included</Badge>
          <Badge variant="secondary">{countsOfActivation.countOfHiddenVariants} hidden</Badge>
        </div>
      }
      description="Choose which compiled configurations appear in the variants table. Hidden variants remain available here."
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      include={{ disabled: mutation.isPending, onChange: handleActivationChange }}
      messageOfEmptyState="No variants match these filters."
      optionsOfOriginFilter={OPTIONS_OF_ORIGIN_FILTER}
      optionsOfStatusFilter={OPTIONS_OF_STATUS_FILTER}
      renderActionsOfTable={(variantsAfterFiltering) => (
        <ActionsOfDataTable>
          <Button
            disabled={
              variantsAfterFiltering.length === LENGTH_OF_EMPTY_COLLECTION || mutation.isPending
            }
            onClick={() => {
              setActivationOfVisibleVariants(variantsAfterFiltering, true);
            }}
            size="sm"
            variant="outline"
          >
            Include filtered
          </Button>
          <Button
            disabled={
              variantsAfterFiltering.length === LENGTH_OF_EMPTY_COLLECTION || mutation.isPending
            }
            onClick={() => {
              setActivationOfVisibleVariants(variantsAfterFiltering, false);
            }}
            size="sm"
            variant="outline"
          >
            Hide filtered
          </Button>
        </ActionsOfDataTable>
      )}
      renderAfterTable={() => (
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
              {updatesOfActivation.length} unsaved{" "}
              {updatesOfActivation.length === COUNT_FOR_SINGULAR_CHANGE_LABEL
                ? "change"
                : "changes"}
            </p>
            <div className="flex items-center gap-2">
              <Button disabled={mutation.isPending} onClick={handleCancel} variant="outline">
                Discard changes
              </Button>
              <Button
                disabled={
                  updatesOfActivation.length === LENGTH_OF_EMPTY_COLLECTION || mutation.isPending
                }
                onClick={handleApply}
              >
                {mutation.isPending ? "Applying…" : "Apply changes"}
              </Button>
            </div>
          </StickyFooterOfDataTable>
        </>
      )}
      showStatusFilter
      title="Manage variants"
      variants={variantsOfTable}
    />
  );
};

export { PanelForVariantManagement };
