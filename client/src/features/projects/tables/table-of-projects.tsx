import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { columnsOfProject } from "@/features/projects/tables/columns-of-project";
import { MobileRowOfProject } from "@/features/projects/tables/mobile-row-of-project";
import { DataTableOfEntities } from "@/shared/components/collections/data-table-of-entities";

interface PropsOfTableOfProjects {
  data: DtoOfSummaryOfProject[];
  onSearchChange: (value: string) => void;
  valueOfSearch: string;
}

const TableOfProjects = ({ data, onSearchChange, valueOfSearch }: PropsOfTableOfProjects) => (
  <DataTableOfEntities
    columns={columnsOfProject}
    data={data}
    getRowId={(project) => project.id}
    namesOfEntity={DEFINITION_OF_PROJECT.names}
    onSearchChange={onSearchChange}
    rowForMobile={MobileRowOfProject}
    valueOfSearch={valueOfSearch}
  />
);

export { TableOfProjects };
