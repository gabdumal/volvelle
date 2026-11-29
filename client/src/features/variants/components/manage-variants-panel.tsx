import {
  type ChangeEvent,
  type Dispatch,
  type SetStateAction,
  useId,
  useMemo,
  useState,
} from "react";

import type { DtoOfVariant, DtoOfVariantCatalogue } from "@/shared/api/generated/variants/commands";

import { useUpdateActivationMutationOfVariant } from "@/features/variants/api/variant.mutations";
import { VariantsTable } from "@/features/variants/components/variants-table";
import {
  type VariantOriginFilter,
  type VariantStatusFilter,
  countActivationStates,
  createActivationUpdates,
  filterVariants,
} from "@/features/variants/variant.utils";
import { HeadingSection } from "@/shared/components/layout/heading-section";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { SelectWithLabel } from "@/shared/components/ui/select-with-label";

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

const STATUS_FILTER_OPTIONS = [
  { label: "All variants", value: "all" },
  { label: "Included", value: "included" },
  { label: "Hidden", value: "hidden" },
] as const;

const ORIGIN_FILTER_OPTIONS = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "Option combinations", value: "cartesian" },
] as const;

const ManageVariantsPanel = ({
  activationById,
  idOfPrototype,
  onActivationByIdChange,
  onCancel,
  onSelectVariant,
  onSuccess,
  variants,
}: PropsOfManageVariantsPanel) => {
  const searchFieldId = useId();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<VariantStatusFilter>("all");
  const [originFilter, setOriginFilter] = useState<VariantOriginFilter>("all");
  const mutation = useUpdateActivationMutationOfVariant();

  const filters = useMemo(
    () => ({ origin: originFilter, query, status: statusFilter }),
    [originFilter, query, statusFilter],
  );
  const visibleVariants = useMemo(
    () => filterVariants(variants, filters, activationById),
    [activationById, filters, variants],
  );
  const counts = useMemo(
    () => countActivationStates(variants, activationById),
    [activationById, variants],
  );
  const updates = useMemo(
    () => createActivationUpdates(variants, activationById),
    [activationById, variants],
  );

  const setVisibleActivation = (isActive: boolean): void => {
    mutation.reset();
    onActivationByIdChange((current) => {
      const next = { ...current };
      for (const variant of visibleVariants) {
        next[variant.id] = isActive;
      }
      return next;
    });
  };

  const handleStatusFilterChange = (value: string | null): void => {
    if (value === "all" || value === "included" || value === "hidden") {
      setStatusFilter(value);
    }
  };

  const handleOriginFilterChange = (value: string | null): void => {
    if (value === "all" || value === "default" || value === "ruleset" || value === "cartesian") {
      setOriginFilter(value);
    }
  };

  const handleSearchChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.currentTarget.value);
  };

  const handleIncludeFiltered = (): void => {
    setVisibleActivation(true);
  };

  const handleHideFiltered = (): void => {
    setVisibleActivation(false);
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
    <section aria-labelledby="manage-variants-heading" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <HeadingSection
          id="manage-variants-heading"
          level="h2"
          subtitle="Choose which compiled configurations appear in the variants table. Hidden variants remain available here."
          title="Manage variants"
        />
        <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
          <Badge variant="secondary">{counts.includedCount} included</Badge>
          <Badge variant="secondary">{counts.hiddenCount} hidden</Badge>
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-[minmax(16rem,1fr)_12rem_14rem]">
        <Field>
          <FieldLabel className="sr-only" htmlFor={searchFieldId}>
            Search variants
          </FieldLabel>
          <Input
            id={searchFieldId}
            onChange={handleSearchChange}
            placeholder="Search names and option settings…"
            type="search"
            value={query}
          />
        </Field>
        <SelectWithLabel
          ariaLabel="Filter by inclusion status"
          className="w-full"
          onValueChange={handleStatusFilterChange}
          options={STATUS_FILTER_OPTIONS}
          value={statusFilter}
        />
        <SelectWithLabel
          ariaLabel="Filter by origin"
          className="w-full"
          onValueChange={handleOriginFilterChange}
          options={ORIGIN_FILTER_OPTIONS}
          value={originFilter}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={visibleVariants.length === EMPTY_COLLECTION_LENGTH || mutation.isPending}
          onClick={handleIncludeFiltered}
          size="sm"
          variant="outline"
        >
          Include filtered
        </Button>
        <Button
          disabled={visibleVariants.length === EMPTY_COLLECTION_LENGTH || mutation.isPending}
          onClick={handleHideFiltered}
          size="sm"
          variant="outline"
        >
          Hide filtered
        </Button>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {visibleVariants.length} of {variants.length} shown
        </span>
      </div>

      <VariantsTable
        emptyMessage="No variants match these filters."
        include={{
          activationById,
          disabled: mutation.isPending,
          onChange: handleActivationChange,
        }}
        onSelectVariant={onSelectVariant}
        variants={visibleVariants}
      />

      {mutation.error === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{mutation.error.message}</AlertDescription>
        </Alert>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-backdrop-filter:bg-background/80">
        <p className="text-xs text-muted-foreground tabular-nums">
          {updates.length} unsaved {updates.length === SINGLE_CHANGE_COUNT ? "change" : "changes"}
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
      </div>
    </section>
  );
};

export { ManageVariantsPanel };
