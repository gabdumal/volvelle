import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { MobileRowOfResource } from "@/shared/components/collections/mobile-row-of-resource";

interface PropsOfMobileRowOfPrototype {
  record: DtoOfSummaryOfPrototype;
}

const MobileRowOfPrototype = ({ record: prototype }: PropsOfMobileRowOfPrototype) => (
  <MobileRowOfResource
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

export { MobileRowOfPrototype };
