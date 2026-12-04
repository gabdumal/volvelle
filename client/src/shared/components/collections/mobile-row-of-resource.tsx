import type { ReactElement } from "react";

import { IconChevronRight } from "@tabler/icons-react";

import { Item, ItemActions, ItemContent, ItemTitle } from "@/shared/components/ui/item";

interface PropsOfMobileRowOfResource {
  name: string;
  render: ReactElement;
}

const MobileRowOfResource = ({ name, render }: PropsOfMobileRowOfResource) => (
  <Item render={render} size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="max-w-full truncate text-foreground">{name}</ItemTitle>
    </ItemContent>
    <ItemActions>
      <IconChevronRight aria-hidden="true" />
    </ItemActions>
  </Item>
);

export { MobileRowOfResource };
export type { PropsOfMobileRowOfResource };
