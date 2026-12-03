import type { ReactElement } from "react";

import { IconChevronRight } from "@tabler/icons-react";

import { NotesOfEntity } from "@/shared/components/collections/notes-of-entity";
import { Item, ItemActions, ItemContent, ItemTitle } from "@/shared/components/ui/item";

interface PropsOfMobileRowOfResource {
  name: string;
  notes?: string;
  render: ReactElement;
}

const MobileRowOfResource = ({ name, notes, render }: PropsOfMobileRowOfResource) => (
  <Item render={render} size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="max-w-full truncate text-foreground">{name}</ItemTitle>
      {typeof notes === "string" ? <NotesOfEntity notes={notes} variant="mobile" /> : null}
    </ItemContent>
    <ItemActions>
      <IconChevronRight aria-hidden="true" />
    </ItemActions>
  </Item>
);

export { MobileRowOfResource };
export type { PropsOfMobileRowOfResource };
