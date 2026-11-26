import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { columnsOfPrototype } from "@/features/prototypes/tables/columns-of-prototype";
import { PrototypeMobileRow } from "@/features/prototypes/tables/prototype-mobile-row";
import { DataTable } from "@/shared/components/collections/data-table/data-table";

interface PropsOfPrototypesTable {
  data: DtoOfSummaryOfPrototype[];
  idOfProject: string;
}

const PrototypesTable = ({ data, idOfProject }: PropsOfPrototypesTable) => (
  <DataTable
    columns={columnsOfPrototype(idOfProject)}
    data={data}
    emptyMessage="No matching prototypes found."
    mobileRow={PrototypeMobileRow}
    mobileSort={{ columnId: "name", label: "Name" }}
    searchLabel="Search prototypes"
    searchPlaceholder="Search prototypes..."
  />
);

export { PrototypesTable };
