import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { ResourceMobileRow } from "@/shared/components/collections/resource-mobile-row";

interface PropsOfPrototypeMobileRow {
  record: DtoOfSummaryOfPrototype;
}

const PrototypeMobileRow = ({ record: prototype }: PropsOfPrototypeMobileRow) => (
  <ResourceMobileRow
    name={prototype.name}
    notes={prototype.notes}
    render={
      <Link
        params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
        to="/projects/$idOfProject/prototypes/$idOfPrototype"
      />
    }
  />
);

export { PrototypeMobileRow };
