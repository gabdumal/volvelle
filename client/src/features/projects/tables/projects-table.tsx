import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { columnsOfProject } from "@/features/projects/tables/columns-of-project";
import { ProjectMobileRow } from "@/features/projects/tables/project-mobile-row";
import { EntityDataTable } from "@/shared/components/collections/entity-data-table";

interface PropsOfProjectsTable {
  data: DtoOfSummaryOfProject[];
  onSearchChange: (value: string) => void;
  searchValue: string;
}

const ProjectsTable = ({ data, onSearchChange, searchValue }: PropsOfProjectsTable) => (
  <EntityDataTable
    columns={columnsOfProject}
    data={data}
    getRowId={(project) => project.id}
    mobileRow={ProjectMobileRow}
    namesOfEntity={DEFINITION_OF_PROJECT.names}
    onSearchChange={onSearchChange}
    searchValue={searchValue}
  />
);

export { ProjectsTable };
