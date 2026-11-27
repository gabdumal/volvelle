import { IconSettings2 } from "@tabler/icons-react";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { VariantsTable } from "@/features/variants/components/variants-table";
import { EmptyDashed } from "@/shared/components/feedback/empty-dashed";
import { Button } from "@/shared/components/ui/button";

const EMPTY_COLLECTION_LENGTH = 0;

interface PropsOfActiveVariantsTable {
  onManage: () => void;
  onSelectVariant: (variant: DtoOfVariant) => void;
  totalCount: number;
  variants: readonly DtoOfVariant[];
}

const ActiveVariantsTable = ({
  onManage,
  onSelectVariant,
  totalCount,
  variants,
}: PropsOfActiveVariantsTable) => {
  const hiddenCount = totalCount - variants.length;

  if (variants.length === EMPTY_COLLECTION_LENGTH) {
    return (
      <EmptyDashed
        action={
          <Button onClick={onManage} variant="outline">
            <IconSettings2 aria-hidden="true" />
            Manage variants
          </Button>
        }
        description={
          totalCount === EMPTY_COLLECTION_LENGTH
            ? "No successfully compiled variants were generated for this prototype."
            : "Include generated variants to make them available in this prototype's workspace."
        }
        icon={<IconSettings2 />}
        title={
          totalCount === EMPTY_COLLECTION_LENGTH ? "No generated variants" : "No active variants"
        }
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">
          {variants.length} included · {hiddenCount} hidden · {totalCount} generated
        </p>
      </div>
      <VariantsTable onSelectVariant={onSelectVariant} variants={variants} />
    </div>
  );
};

export { ActiveVariantsTable };
