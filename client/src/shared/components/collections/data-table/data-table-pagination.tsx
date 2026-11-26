import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";

import { Button } from "@/shared/components/ui/button";

interface PropsOfDataTablePagination {
  canGoToNextPage: boolean;
  canGoToPreviousPage: boolean;
  label: string;
  onNextPage: () => void;
  onPreviousPage: () => void;
}

const DataTablePagination = ({
  canGoToNextPage,
  canGoToPreviousPage,
  label,
  onNextPage,
  onPreviousPage,
}: PropsOfDataTablePagination) => (
  <div className="flex items-center justify-between gap-3">
    <p className="text-xs text-muted-foreground tabular-nums">{label}</p>
    <div className="flex items-center gap-1">
      <Button
        aria-label="Previous page"
        disabled={!canGoToPreviousPage}
        onClick={onPreviousPage}
        size="icon-sm"
        variant="outline"
      >
        <IconChevronLeft aria-hidden="true" />
      </Button>
      <Button
        aria-label="Next page"
        disabled={!canGoToNextPage}
        onClick={onNextPage}
        size="icon-sm"
        variant="outline"
      >
        <IconChevronRight aria-hidden="true" />
      </Button>
    </div>
  </div>
);

export { DataTablePagination };
