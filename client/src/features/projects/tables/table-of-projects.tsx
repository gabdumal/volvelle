import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { columnsOfProject } from "@/features/projects/tables/columns-of-project";
import { MobileRowOfProject } from "@/features/projects/tables/mobile-row-of-project";
import { DataTableOfEntities } from "@/shared/components/collections/data-table-of-entities";

interface PropsOfTableOfProjects {
  data: DtoOfSummaryOfProject[];
  isLoading?: boolean;
  onSearchChange: (value: string) => void;
  valueOfSearch: string;
}

const TableOfProjects = ({
  data,
  isLoading,
  onSearchChange,
  valueOfSearch,
}: PropsOfTableOfProjects) => (
  <DataTableOfEntities
    columns={columnsOfProject}
    data={data}
    getRowId={(project) => project.id}
    isLoading={isLoading}
    namesOfEntity={DEFINITION_OF_PROJECT.names}
    onSearchChange={onSearchChange}
    rowForMobile={MobileRowOfProject}
    valueOfSearch={valueOfSearch}
  />
);

export { TableOfProjects };
