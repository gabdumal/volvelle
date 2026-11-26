import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { columnsOfPrototype } from "@/features/prototypes/tables/columns-of-prototype";
import { PrototypeMobileRow } from "@/features/prototypes/tables/prototype-mobile-row";
import { DataTable } from "@/shared/components/collections/data-table/data-table";
import { EmptySearchResults } from "@/shared/components/collections/empty-search-results";

interface PropsOfPrototypesTable {
  data: DtoOfSummaryOfPrototype[];
  idOfProject: string;
  onSearchChange: (value: string) => void;
  searchValue: string;
}

const PrototypesTable = ({
  data,
  idOfProject,
  onSearchChange,
  searchValue,
}: PropsOfPrototypesTable) => (
  <DataTable
    columns={columnsOfPrototype(idOfProject)}
    data={data}
    emptyResult={<EmptySearchResults nameOfEntity="prototypes" searchQuery={searchValue} />}
    mobileRow={PrototypeMobileRow}
    mobileSort={{ columnId: "name", label: "Name" }}
    onSearchChange={onSearchChange}
    searchLabel="Search prototypes"
    searchPlaceholder="Search prototypes..."
    searchValue={searchValue}
  />
);

export { PrototypesTable };
