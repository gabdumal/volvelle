import { type Dispatch, type SetStateAction, useMemo } from "react";

import type { ActivationByIdOfVariant } from "@/features/variants/state/state-of-variant-workspace";
import type {
  DtoOfCatalogueOfVariants,
  DtoOfVariant,
} from "@/shared/api/generated/variants/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import { useUpdateActivationMutationOfVariant } from "@/features/variants/api/mutations-of-variant";
import { TableOfVariants } from "@/features/variants/components/table-of-variants";
import {
  countActivationStates,
  createActivationUpdates,
} from "@/features/variants/utilities-of-variant";
import {
  ActionsOfDataTable,
  StickyFooterOfDataTable,
} from "@/shared/components/collections/data-table";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPanelForVariantManagement {
  activationByIdOfVariant: Readonly<ActivationByIdOfVariant>;
  idOfPrototype: string;
  onActivationByIdChange: Dispatch<SetStateAction<ActivationByIdOfVariant>>;
  onCancel: () => void;
  onSuccess: (catalogue: DtoOfCatalogueOfVariants) => void;
  variants: readonly DtoOfVariant[];
}

const LENGTH_OF_EMPTY_COLLECTION = 0;
const COUNT_FOR_SINGULAR_CHANGE_LABEL = 1;

const OPTIONS_OF_STATUS_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All variants", value: "all" },
  { label: "Included", value: "included" },
  { label: "Hidden", value: "hidden" },
];

const OPTIONS_OF_ORIGIN_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "Option combinations", value: "cartesian" },
];

const PanelForVariantManagement = ({
  activationByIdOfVariant,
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
          <Badge variant="secondary">{countsOfActivation.includedCount} included</Badge>
          <Badge variant="secondary">{countsOfActivation.hiddenCount} hidden</Badge>
        </div>
      }
      description="Choose which compiled configurations appear in the variants table. Hidden variants remain available here."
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
            <Alert variant="destructive">
              <AlertDescription>{mutation.error.message}</AlertDescription>
            </Alert>
          )}
          <StickyFooterOfDataTable>
            <p className="text-xs text-muted-foreground tabular-nums">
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
