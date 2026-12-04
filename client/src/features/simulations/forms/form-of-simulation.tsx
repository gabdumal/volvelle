import { useId } from "react";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import {
  FIELDS_OF_FORM_OF_SIMULATION,
  type FieldOfFormOfSimulation,
  FieldsOfFormOfSimulation,
} from "@/features/simulations/forms/fields/fields-of-form-of-simulation";
import {
  SCHEMA_OF_FORM_OF_SIMULATION,
  type ValuesOfFormOfSimulation,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { useAgentConfigurationsForAssignments } from "@/features/simulations/hooks/use-agent-configurations-for-assignments";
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
  defaultValues: ValuesOfFormOfSimulation;
  idOfVariant: string;
  onCancel: () => Promise<unknown>;
  onSuccess: (simulation: DtoOfSimulation) => Promise<unknown>;
  registeredAgentNames: readonly string[];
  submit: (values: ValuesOfFormOfSimulation) => Promise<DtoOfSimulation>;
}

const FormOfSimulation = ({
  defaultValues,
  idOfVariant,
  onCancel,
  onSuccess,
  registeredAgentNames,
  submit,
}: PropsOfFormOfSimulation) => {
  const idOfPlayerAssignments = useId();
  const {
    agentConfigurations,
    errorOfAgentConfigurations,
    handleAgentSelected,
    registeredNamesOfAgentsBeingInspected,
  } = useAgentConfigurationsForAssignments(idOfVariant);
  const form = useFormForEntity<ValuesOfFormOfSimulation, DtoOfSimulation, FieldOfFormOfSimulation>(
    {
      allowedFields: FIELDS_OF_FORM_OF_SIMULATION,
      defaultValues,
      getNameOfRecord: (simulation) => simulation.name,
      mode: "create",
      namesOfEntity: DEFINITION_OF_SIMULATION.names,
      onSuccess,
      submit,
      validator: SCHEMA_OF_FORM_OF_SIMULATION,
    },
  );

  return (
    <form.AppForm>
      <form.FormForEntity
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
      </form.FormForEntity>
    </form.AppForm>
  );
};

export { FormOfSimulation };
