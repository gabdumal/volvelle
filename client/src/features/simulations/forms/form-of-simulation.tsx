import { useId } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { useCreateMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import {
  FIELDS_OF_FORM_OF_SIMULATION,
  type FieldOfFormOfSimulation,
  FieldsOfFormOfSimulation,
} from "@/features/simulations/forms/fields-of-form-of-simulation";
import {
  SCHEMA_OF_FORM_OF_SIMULATION,
  type ValuesOfFormOfSimulation,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schema-of-form-of-simulation";
import { useAgentConfigurationsForAssignments } from "@/features/simulations/hooks/use-agent-configurations-for-assignments";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

const InformationAboutSimulationQueue = () => (
  <Alert className="text-muted-foreground" role="note">
    <AlertDescription>
      The simulation is added to the global FIFO queue automatically.
    </AlertDescription>
  </Alert>
);

interface PropsOfFormOfSimulation {
  countOfPlayers: number;
  idOfVariant: string;
  onCancel: () => Promise<unknown>;
  onCreated: (idOfSimulation: string) => Promise<void>;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  registeredAgentNames: readonly string[];
  variant: DtoOfVariant;
}

const FormOfSimulation = ({
  countOfPlayers,
  idOfVariant,
  onCancel,
  onCreated,
  project,
  prototype,
  registeredAgentNames,
  variant,
}: PropsOfFormOfSimulation) => {
  const idOfPlayerAssignments = useId();
  const mutation = useCreateMutationOfSimulation();
  const {
    agentConfigurations,
    errorOfAgentConfigurations,
    handleAgentSelected,
    registeredNamesOfAgentsBeingInspected,
  } = useAgentConfigurationsForAssignments(idOfVariant);
  const form = useFormForEntity<ValuesOfFormOfSimulation, DtoOfSimulation, FieldOfFormOfSimulation>(
    {
      allowedFields: FIELDS_OF_FORM_OF_SIMULATION,
      defaultValues: createDefaultValuesOfFormOfSimulation(countOfPlayers),
      getNameOfRecord: (simulation) => simulation.name,
      mode: "create",
      namesOfEntity: DEFINITION_OF_SIMULATION.names,
      onSuccess: async (simulation) => {
        await onCreated(simulation.id);
      },
      submit: async (values) =>
        await mutation.mutateAsync(createRequestOfSimulation(idOfVariant, values)),
      validator: SCHEMA_OF_FORM_OF_SIMULATION,
    },
  );

  return (
    <form.AppForm>
      <form.PageForEntityForm
        breadcrumbs={
          <BreadcrumbsOfVariant
            current="Create simulation"
            project={project}
            prototype={prototype}
            variant={variant}
          />
        }
        mode="create"
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
      >
        <FieldsOfFormOfSimulation
          agentConfigurations={agentConfigurations}
          errorOfAgentConfigurations={errorOfAgentConfigurations}
          form={form}
          idOfPlayerAssignments={idOfPlayerAssignments}
          onAgentSelected={handleAgentSelected}
          registeredAgentNames={registeredAgentNames}
          registeredNamesOfAgentsBeingInspected={registeredNamesOfAgentsBeingInspected}
        />
        <InformationAboutSimulationQueue />
      </form.PageForEntityForm>
    </form.AppForm>
  );
};

export { FormOfSimulation };
