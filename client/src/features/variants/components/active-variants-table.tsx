import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/ui/select-with-label";

import { VariantsTable } from "@/features/variants/components/variants-table";
import { DataTableResults } from "@/shared/components/collections/data-table";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfActiveVariantsTable {
  onSelectVariant: (variant: DtoOfVariant) => void;
  totalCount: number;
  variants: readonly DtoOfVariant[];
}

const ORIGIN_FILTER_OPTIONS: readonly OptionOfSelectWithLabel[] = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "Option combinations", value: "cartesian" },
];

const ActiveVariantsTable = ({
  onSelectVariant,
  totalCount,
  variants,
}: PropsOfActiveVariantsTable) => {
  const hiddenCount = totalCount - variants.length;
  const emptyMessage =
    variants.length === EMPTY
      ? "No variants are currently included. Use Manage variants to include a configuration."
      : "No included variants match these filters.";

  return (
    <VariantsTable
      description="Review the compiled configurations currently available in this prototype. Use the search and filters to find a specific variant."
      emptyMessage={emptyMessage}
      onSelectVariant={onSelectVariant}
      originFilterOptions={ORIGIN_FILTER_OPTIONS}
      renderResults={(filteredCount) => (
        <div className="flex flex-wrap items-center gap-2">
          <DataTableResults count={filteredCount} label={`of ${variants.length} included`} />
          <span className="text-xs text-muted-foreground tabular-nums">
            · {hiddenCount} hidden · {totalCount} generated
          </span>
        </div>
      )}
      title="Included variants"
      variants={variants}
    />
  );
};

export { ActiveVariantsTable };
