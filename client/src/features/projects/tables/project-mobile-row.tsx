import { IconChevronRight } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/shared/components/ui/item";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfProjectMobileRow {
  record: DtoOfSummaryOfProject;
}

const ProjectMobileRow = ({ record: project }: PropsOfProjectMobileRow) => (
  <Item
    render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />}
    size="sm"
    variant="outline"
  >
    <ItemContent>
      <ItemTitle className="max-w-full truncate">{project.name}</ItemTitle>
      <ItemDescription>
        {project.notes.length > EMPTY ? project.notes : "No notes provided."}
      </ItemDescription>
    </ItemContent>
    <ItemActions>
      <IconChevronRight aria-hidden="true" />
    </ItemActions>
  </Item>
);

export { ProjectMobileRow };
