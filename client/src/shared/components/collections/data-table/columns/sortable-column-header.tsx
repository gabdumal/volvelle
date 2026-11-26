import { IconArrowDown, IconArrowUp, IconArrowsSort } from "@tabler/icons-react";

import { Button } from "@/shared/components/ui/button";

type SortDirection = false | "asc" | "desc";

interface PropsOfSortableColumnHeader {
  ariaLabel: string;
  direction: SortDirection;
  label: string;
  onToggle: () => void;
}

const IconOfSortDirection = ({ direction }: { direction: SortDirection }) => {
  if (direction === "asc") {
    return <IconArrowUp aria-hidden="true" />;
  }

  if (direction === "desc") {
    return <IconArrowDown aria-hidden="true" />;
  }

  return <IconArrowsSort aria-hidden="true" />;
};

const SortableColumnHeader = ({
  ariaLabel,
  direction,
  label,
  onToggle,
}: PropsOfSortableColumnHeader) => (
  <Button aria-label={ariaLabel} className="-ml-2" onClick={onToggle} size="sm" variant="ghost">
    {label}
    <IconOfSortDirection direction={direction} />
  </Button>
);

export { SortableColumnHeader };
export type { SortDirection };
