import { type Dispatch, type SetStateAction, useMemo } from "react";

import type { DtoOfVariant, DtoOfVariantCatalogue } from "@/shared/api/generated/variants/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/ui/select-with-label";

import { useUpdateActivationMutationOfVariant } from "@/features/variants/api/variant.mutations";
import { VariantsTable } from "@/features/variants/components/variants-table";
import { countActivationStates, createActivationUpdates } from "@/features/variants/variant.utils";
import {
  DataTableActions,
  DataTableStickyFooter,
} from "@/shared/components/collections/data-table";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

type ActivationByVariantId = Partial<Record<string, boolean>>;

interface PropsOfManageVariantsPanel {
  activationById: Readonly<ActivationByVariantId>;
  idOfPrototype: string;
  onActivationByIdChange: Dispatch<SetStateAction<ActivationByVariantId>>;
  onCancel: () => void;
  onSelectVariant: (variant: DtoOfVariant) => void;
  onSuccess: (catalogue: DtoOfVariantCatalogue) => void;
  variants: readonly DtoOfVariant[];
}

const EMPTY_COLLECTION_LENGTH = 0;
const SINGLE_CHANGE_COUNT = 1;

const STATUS_FILTER_OPTIONS: readonly OptionOfSelectWithLabel[] = [
  { label: "All variants", value: "all" },
  { label: "Included", value: "included" },
  { label: "Hidden", value: "hidden" },
];

const ORIGIN_FILTER_OPTIONS: readonly OptionOfSelectWithLabel[] = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "Option combinations", value: "cartesian" },
];

const ManageVariantsPanel = ({
  activationById,
  idOfPrototype,
  onActivationByIdChange,
  onCancel,
  onSelectVariant,
  onSuccess,
  variants,
}: PropsOfManageVariantsPanel) => {
  const mutation = useUpdateActivationMutationOfVariant();
  const tableVariants = useMemo(
    () =>
      variants.map((variant) => ({
        ...variant,
        isActive: activationById[variant.id] ?? variant.isActive,
      })),
    [activationById, variants],
  );
  const counts = useMemo(
    () => countActivationStates(variants, activationById),
    [activationById, variants],
  );
  const updates = useMemo(
    () => createActivationUpdates(variants, activationById),
    [activationById, variants],
  );

  const setVisibleActivation = (
    filteredVariants: readonly DtoOfVariant[],
    isActive: boolean,
  ): void => {
    mutation.reset();
    onActivationByIdChange((current) => {
      const next = { ...current };
      for (const variant of filteredVariants) {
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
      .mutateAsync({ idOfPrototype, updates })
      .then(onSuccess)
      .catch(() => {
        // Keep staged changes visible and show the mutation error below the table.
      });
  };

  return (
    <VariantsTable
      description="Choose which compiled configurations appear in the variants table. Hidden variants remain available here."
      emptyMessage="No variants match these filters."
      include={{ disabled: mutation.isPending, onChange: handleActivationChange }}
      onSelectVariant={onSelectVariant}
      originFilterOptions={ORIGIN_FILTER_OPTIONS}
      renderAfterTable={() => (
        <>
          {mutation.error === null ? null : (
            <Alert variant="destructive">
              <AlertDescription>{mutation.error.message}</AlertDescription>
            </Alert>
          )}
          <DataTableStickyFooter>
            <p className="text-xs text-muted-foreground tabular-nums">
              {updates.length} unsaved{" "}
              {updates.length === SINGLE_CHANGE_COUNT ? "change" : "changes"}
            </p>
            <div className="flex items-center gap-2">
              <Button disabled={mutation.isPending} onClick={handleCancel} variant="outline">
                Discard changes
              </Button>
              <Button
                disabled={updates.length === EMPTY_COLLECTION_LENGTH || mutation.isPending}
                onClick={handleApply}
              >
                {mutation.isPending ? "Applying…" : "Apply changes"}
              </Button>
            </div>
          </DataTableStickyFooter>
        </>
      )}
      renderTableActions={(filteredVariants) => (
        <DataTableActions>
          <Button
            disabled={filteredVariants.length === EMPTY_COLLECTION_LENGTH || mutation.isPending}
            onClick={() => {
              setVisibleActivation(filteredVariants, true);
            }}
            size="sm"
            variant="outline"
          >
            Include filtered
          </Button>
          <Button
            disabled={filteredVariants.length === EMPTY_COLLECTION_LENGTH || mutation.isPending}
            onClick={() => {
              setVisibleActivation(filteredVariants, false);
            }}
            size="sm"
            variant="outline"
          >
            Hide filtered
          </Button>
        </DataTableActions>
      )}
      sectionActions={
        <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
          <Badge variant="secondary">{counts.includedCount} included</Badge>
          <Badge variant="secondary">{counts.hiddenCount} hidden</Badge>
        </div>
      }
      showStatusFilter
      statusFilterOptions={STATUS_FILTER_OPTIONS}
      title="Manage variants"
      variants={tableVariants}
    />
  );
};

export { ManageVariantsPanel };
