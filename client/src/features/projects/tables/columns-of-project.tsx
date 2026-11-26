import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { createEntityColumns } from "@/shared/components/collections/data-table/columns/create-entity-columns";

const columnsOfProject = createEntityColumns<DtoOfSummaryOfProject>({
  namesOfEntity: DEFINITION_OF_PROJECT.names,
  renderNameLink: (project, className) => (
    <Link className={className} params={{ idOfProject: project.id }} to="/projects/$idOfProject">
      {project.name}
    </Link>
  ),
});

export { columnsOfProject };
