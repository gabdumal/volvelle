import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { TableOfVariants } from "@/features/variants/components/table-of-variants";
import { OPTIONS_OF_ORIGIN_FILTER } from "@/features/variants/options-of-variant-filter";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfTableOfActiveVariants {
  idOfProject: string;
  idOfPrototype: string;
  totalCount: number;
  variants: readonly DtoOfVariant[];
}

const TableOfActiveVariants = ({
  idOfProject,
  idOfPrototype,
  totalCount,
  variants,
}: PropsOfTableOfActiveVariants) => {
  const hiddenCount = totalCount - variants.length;
  const messageOfEmptyState =
    variants.length === EMPTY
      ? "No variants are currently included. Use the “manage variants” tab to include a configuration."
      : "No included variants match these filters.";

  return (
    <TableOfVariants
      description="Review the compiled configurations currently available in this prototype. Use the search and filters to find a specific variant."
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      messageOfEmptyState={messageOfEmptyState}
      optionsOfOriginFilter={OPTIONS_OF_ORIGIN_FILTER}
      renderResults={(countOfFilteredVariants) => (
        <div className="flex flex-wrap items-center gap-2">
          <ResultsOfDataTable
            count={countOfFilteredVariants}
            label={`of ${variants.length} included`}
          />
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

export { TableOfActiveVariants };
