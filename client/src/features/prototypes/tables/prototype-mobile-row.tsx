import { IconChevronRight } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/shared/components/ui/item";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPrototypeMobileRow {
  record: DtoOfSummaryOfPrototype;
}

const PrototypeMobileRow = ({ record: prototype }: PropsOfPrototypeMobileRow) => (
  <Item
    render={
      <Link
        params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
        to="/projects/$idOfProject/prototypes/$idOfPrototype"
      />
    }
    size="sm"
    variant="outline"
  >
    <ItemContent>
      <ItemTitle className="max-w-full truncate">{prototype.name}</ItemTitle>
      <ItemDescription>
        {prototype.notes.length > EMPTY ? prototype.notes : "No notes provided."}
      </ItemDescription>
    </ItemContent>
    <ItemActions>
      <IconChevronRight aria-hidden="true" />
    </ItemActions>
  </Item>
);

export { PrototypeMobileRow };
