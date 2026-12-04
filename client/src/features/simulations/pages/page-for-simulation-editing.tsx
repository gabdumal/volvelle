import type { ReactNode } from "react";

import { useNavigate } from "@tanstack/react-router";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { FormOfSimulationAnnotations } from "@/features/simulations/forms/form-of-simulation-annotations";

interface PropsOfPageForSimulationEditing {
  breadcrumbs: ReactNode;
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
  simulation: DtoOfSimulation;
}

const PageForSimulationEditing = ({
  breadcrumbs,
  idOfProject,
  idOfPrototype,
  idOfVariant,
  simulation,
}: PropsOfPageForSimulationEditing) => {
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit",
  });

  const navigateToSimulationDetails = async (): Promise<void> => {
    await navigate({
      params: {
        idOfProject,
        idOfPrototype,
        idOfSimulation: simulation.id,
        idOfVariant,
      },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <FormOfSimulationAnnotations
      breadcrumbs={breadcrumbs}
      key={simulation.id}
      onCancel={navigateToSimulationDetails}
      onSuccess={navigateToSimulationDetails}
      simulation={simulation}
    />
  );
};

export { PageForSimulationEditing };
export type { PropsOfPageForSimulationEditing };
