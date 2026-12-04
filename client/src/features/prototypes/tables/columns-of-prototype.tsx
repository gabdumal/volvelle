import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { createColumnsOfEntity } from "@/shared/components/collections/data-table/columns/create-columns-of-entity";

const columnsOfPrototype = createColumnsOfEntity<DtoOfSummaryOfPrototype>({
  getSearchableText: (prototype) => `${prototype.name} ${prototype.notes}`,
  namesOfEntity: DEFINITION_OF_PROTOTYPE.names,
  renderNameLink: (prototype) => (
    <Link
      params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
      to="/projects/$idOfProject/prototypes/$idOfPrototype"
    />
  ),
});

export { columnsOfPrototype };
