import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { createColumnsOfEntity } from "@/shared/components/collections/data-table/columns/create-columns-of-entity";

const columnsOfProject = createColumnsOfEntity<DtoOfSummaryOfProject>({
  getSearchableText: (project) => `${project.name} ${project.notes}`,
  namesOfEntity: DEFINITION_OF_PROJECT.names,
  renderNameLink: (project) => (
    <Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />
  ),
});

export { columnsOfProject };
