import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { columnsOfProject } from "@/features/projects/tables/columns-of-project";
import { ProjectMobileRow } from "@/features/projects/tables/project-mobile-row";
import { DataTable } from "@/shared/components/collections/data-table/data-table";
import { EmptySearchResults } from "@/shared/components/collections/empty-search-results";

interface PropsOfProjectsTable {
  data: DtoOfSummaryOfProject[];
  onSearchChange: (value: string) => void;
  searchValue: string;
}

const ProjectsTable = ({ data, onSearchChange, searchValue }: PropsOfProjectsTable) => (
  <DataTable
    columns={columnsOfProject}
    data={data}
    emptyResult={<EmptySearchResults nameOfEntity="projects" searchQuery={searchValue} />}
    mobileRow={ProjectMobileRow}
    mobileSort={{ columnId: "name", label: "Name" }}
    onSearchChange={onSearchChange}
    searchLabel="Search projects"
    searchPlaceholder="Search projects..."
    searchValue={searchValue}
  />
);

export { ProjectsTable };
