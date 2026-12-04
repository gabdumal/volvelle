import { useNavigate } from "@tanstack/react-router";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { useUpdateAnnotationsMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { FormOfSimulationAnnotations } from "@/features/simulations/forms/form-of-simulation-annotations";
import {
  type ValuesOfFormOfSimulationAnnotations,
  getValuesOfFormOfSimulationAnnotations,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation-annotations";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfPageForSimulationEditing {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  simulation: DtoOfSimulation;
}

const PageForSimulationEditing = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  simulation,
}: PropsOfPageForSimulationEditing) => {
  const mutation = useUpdateAnnotationsMutationOfSimulation();
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit",
  });

  const submit = async (values: ValuesOfFormOfSimulationAnnotations) =>
    await mutation.mutateAsync({
      id: simulation.id,
      name: values.name.trim(),
      notes: values.notes,
    });

  const navigateToSimulationDetails = async (): Promise<void> => {
    await navigate({
      params: {
        idOfProject,
        idOfPrototype,
        idOfSimulation: simulation.id,
        idOfVariant: simulation.idOfVariant,
      },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Edit simulation" />}
      title="Edit simulation"
    >
      <FormOfSimulationAnnotations
        defaultValues={getValuesOfFormOfSimulationAnnotations(simulation)}
        key={simulation.id}
        onCancel={navigateToSimulationDetails}
        onSuccess={navigateToSimulationDetails}
        submit={submit}
      />
    </Page>
  );
};

export { PageForSimulationEditing };
export type { PropsOfPageForSimulationEditing };
