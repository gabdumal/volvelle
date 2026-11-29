import type { ReactElement } from "react";

import { IconChevronRight } from "@tabler/icons-react";

import { EntityNotes } from "@/shared/components/collections/entity-notes";
import { Item, ItemActions, ItemContent, ItemTitle } from "@/shared/components/ui/item";

interface PropsOfResourceMobileRow {
  name: string;
  notes: string;
  render: ReactElement;
}

const ResourceMobileRow = ({ name, notes, render }: PropsOfResourceMobileRow) => (
  <Item render={render} size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="max-w-full truncate">{name}</ItemTitle>
      <EntityNotes notes={notes} variant="mobile" />
    </ItemContent>
    <ItemActions>
      <IconChevronRight aria-hidden="true" />
    </ItemActions>
  </Item>
);

export { ResourceMobileRow };
export type { PropsOfResourceMobileRow };
