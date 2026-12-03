import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { FormOfSimulationAnnotations } from "@/features/simulations/forms/form-of-simulation-annotations";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";

interface PropsOfPageForSimulationEditing {
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  simulation: DtoOfSimulation;
  variant: DtoOfVariant;
}

const PageForSimulationEditing = ({
  project,
  prototype,
  simulation,
  variant,
}: PropsOfPageForSimulationEditing) => {
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit",
  });

  const navigateToSimulationDetails = async (): Promise<void> => {
    await navigate({
      params: {
        idOfProject: project.id,
        idOfPrototype: prototype.id,
        idOfSimulation: simulation.id,
        idOfVariant: variant.id,
      },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <FormOfSimulationAnnotations
      breadcrumbs={
        <BreadcrumbsOfVariant
          current="Edit simulation"
          project={project}
          prototype={prototype}
          variant={variant}
        />
      }
      key={simulation.id}
      onCancel={navigateToSimulationDetails}
      onSuccess={navigateToSimulationDetails}
      simulation={simulation}
    />
  );
};

export { PageForSimulationEditing };
export type { PropsOfPageForSimulationEditing };
