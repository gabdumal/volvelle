import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { columnsOfPrototype } from "@/features/prototypes/tables/columns-of-prototype";
import { MobileRowOfPrototype } from "@/features/prototypes/tables/mobile-row-of-prototype";
import { DataTableOfEntities } from "@/shared/components/collections/data-table-of-entities";

interface PropsOfTableOfPrototypes {
  data: DtoOfSummaryOfPrototype[];
  onSearchChange: (value: string) => void;
  valueOfSearch: string;
}

const TableOfPrototypes = ({ data, onSearchChange, valueOfSearch }: PropsOfTableOfPrototypes) => (
  <DataTableOfEntities
    columns={columnsOfPrototype}
    data={data}
    getRowId={(prototype) => prototype.id}
    namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
    onSearchChange={onSearchChange}
    rowForMobile={MobileRowOfPrototype}
    valueOfSearch={valueOfSearch}
  />
);

export { TableOfPrototypes };
