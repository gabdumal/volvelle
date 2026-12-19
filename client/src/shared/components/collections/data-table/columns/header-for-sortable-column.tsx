import type { MouseEventHandler } from "react";

import { IconArrowDown, IconArrowUp, IconArrowsSort } from "@tabler/icons-react";

import { Button } from "@/shared/components/ui/button";

type SortDirection = false | "asc" | "desc";

interface PropsOfHeaderForSortableColumn {
  ariaLabel: string;
  direction: SortDirection;
  label: string;
  onToggle: MouseEventHandler<HTMLButtonElement>;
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

const HeaderForSortableColumn = ({
  ariaLabel,
  direction,
  label,
  onToggle,
}: PropsOfHeaderForSortableColumn) => (
  <Button aria-label={ariaLabel} className="px-0" onClick={onToggle} size="sm" variant="ghost">
    {label}
    <IconOfSortDirection direction={direction} />
  </Button>
);

export { HeaderForSortableColumn };
export type { SortDirection };
