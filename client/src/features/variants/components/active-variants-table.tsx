import { type ChangeEvent, useId, useMemo, useState } from "react";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { VariantsTable } from "@/features/variants/components/variants-table";
import { type VariantOriginFilter, filterVariants } from "@/features/variants/variant.utils";
import { HeadingSection } from "@/shared/components/layout/heading-section";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { SelectWithLabel } from "@/shared/components/ui/select-with-label";

interface PropsOfActiveVariantsTable {
  onSelectVariant: (variant: DtoOfVariant) => void;
  totalCount: number;
  variants: readonly DtoOfVariant[];
}

const EMPTY_COLLECTION_LENGTH = 0;

const ORIGIN_FILTER_OPTIONS = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "Option combinations", value: "cartesian" },
] as const;

const ActiveVariantsTable = ({
  onSelectVariant,
  totalCount,
  variants,
}: PropsOfActiveVariantsTable) => {
  const searchFieldId = useId();
  const [query, setQuery] = useState("");
  const [originFilter, setOriginFilter] = useState<VariantOriginFilter>("all");
  const [optionFilter, setOptionFilter] = useState("all");

  const availableOptions = useMemo(
    () =>
      Array.from(new Set(variants.flatMap((variant) => variant.effectiveOptions))).sort(
        (left, right) => left.localeCompare(right),
      ),
    [variants],
  );
  const currentOptionFilter = availableOptions.includes(optionFilter) ? optionFilter : "all";

  const optionFilterOptions = useMemo(
    () => [
      { label: "All options", value: "all" },
      ...availableOptions.map((option) => ({ label: option, value: option })),
    ],
    [availableOptions],
  );

  const visibleVariants = useMemo(() => {
    const matchingVariants = filterVariants(
      variants,
      { origin: originFilter, query, status: "included" },
      {},
    );

    if (currentOptionFilter === "all") {
      return matchingVariants;
    }

    return matchingVariants.filter((variant) =>
      variant.effectiveOptions.includes(currentOptionFilter),
    );
  }, [currentOptionFilter, originFilter, query, variants]);

  const handleSearchChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.currentTarget.value);
  };

  const handleOriginFilterChange = (value: string | null): void => {
    if (value === "all" || value === "default" || value === "ruleset" || value === "cartesian") {
      setOriginFilter(value);
    }
  };

  const handleOptionFilterChange = (value: string | null): void => {
    if (value !== null && (value === "all" || availableOptions.includes(value))) {
      setOptionFilter(value);
    }
  };

  const hiddenCount = totalCount - variants.length;
  const emptyMessage =
    variants.length === EMPTY_COLLECTION_LENGTH
      ? "No variants are currently included. Use Manage variants to include a configuration."
      : "No included variants match these filters.";

  return (
    <section aria-labelledby="included-variants-heading" className="flex min-w-0 flex-col gap-4">
      <HeadingSection
        id="included-variants-heading"
        level="h2"
        subtitle="Review the compiled configurations currently available in this prototype. Use the search and filters to find a specific variant."
        title="Included variants"
      />

      <div className="grid min-w-0 gap-2 md:grid-cols-[minmax(16rem,1fr)_12rem_minmax(12rem,16rem)]">
        <Field className="min-w-0">
          <FieldLabel className="sr-only" htmlFor={searchFieldId}>
            Search included variants
          </FieldLabel>
          <Input
            className="w-full"
            id={searchFieldId}
            onChange={handleSearchChange}
            placeholder="Search names and option settings…"
            type="search"
            value={query}
          />
        </Field>
        <SelectWithLabel
          ariaLabel="Filter by origin"
          className="w-full"
          onValueChange={handleOriginFilterChange}
          options={ORIGIN_FILTER_OPTIONS}
          value={originFilter}
        />
        <SelectWithLabel
          ariaLabel="Filter by option"
          className="w-full"
          onValueChange={handleOptionFilterChange}
          options={optionFilterOptions}
          value={currentOptionFilter}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">
          {visibleVariants.length} of {variants.length} included · {hiddenCount} hidden ·{" "}
          {totalCount} generated
        </p>
      </div>

      <VariantsTable
        emptyMessage={emptyMessage}
        onSelectVariant={onSelectVariant}
        variants={visibleVariants}
      />
    </section>
  );
};

export { ActiveVariantsTable };
