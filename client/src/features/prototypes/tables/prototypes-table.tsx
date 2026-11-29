import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { columnsOfPrototype } from "@/features/prototypes/tables/columns-of-prototype";
import { PrototypeMobileRow } from "@/features/prototypes/tables/prototype-mobile-row";
import { EntityDataTable } from "@/shared/components/collections/entity-data-table";

interface PropsOfPrototypesTable {
  data: DtoOfSummaryOfPrototype[];
  onSearchChange: (value: string) => void;
  searchValue: string;
}

const PrototypesTable = ({ data, onSearchChange, searchValue }: PropsOfPrototypesTable) => (
  <EntityDataTable
    columns={columnsOfPrototype}
    data={data}
    getRowId={(prototype) => prototype.id}
    mobileRow={PrototypeMobileRow}
    namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
    onSearchChange={onSearchChange}
    searchValue={searchValue}
  />
);

export { PrototypesTable };
