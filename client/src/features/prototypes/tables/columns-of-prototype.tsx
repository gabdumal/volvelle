import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { createEntityColumns } from "@/shared/components/collections/data-table/columns/create-entity-columns";

const columnsOfPrototype = createEntityColumns<DtoOfSummaryOfPrototype>({
  namesOfEntity: DEFINITION_OF_PROTOTYPE.names,
  renderNameLink: (prototype, className) => (
    <Link
      className={className}
      params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
      to="/projects/$idOfProject/prototypes/$idOfPrototype"
    >
      {prototype.name}
    </Link>
  ),
});

export { columnsOfPrototype };
