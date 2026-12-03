import { Link, useParams } from "@tanstack/react-router";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { MobileRowOfResource } from "@/shared/components/collections/mobile-row-of-resource";

interface PropsOfMobileRowOfSimulation {
  record: DtoOfSimulation;
}

const MobileRowOfSimulation = ({ record: simulation }: PropsOfMobileRowOfSimulation) => {
  const { idOfProject, idOfPrototype, idOfVariant } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
  });

  return (
    <MobileRowOfResource
      name={simulation.name}
      render={
        <Link
          params={{
            idOfProject,
            idOfPrototype,
            idOfSimulation: simulation.id,
            idOfVariant,
          }}
          to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
        />
      }
    />
  );
};

export { MobileRowOfSimulation };
export type { PropsOfMobileRowOfSimulation };
