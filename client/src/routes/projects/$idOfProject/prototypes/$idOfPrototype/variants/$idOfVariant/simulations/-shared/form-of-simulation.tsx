import { useId } from "react";

import type {
  ResponseOfSimulationCreation,
  ResponseOfSimulationUpdate,
} from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import {
  FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type FieldOfFormOfSimulationAnnotations,
  SCHEMA_OF_FORM_OF_SIMULATION,
  SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type ValuesOfFormOfSimulation,
  type ValuesOfFormOfSimulationAnnotations,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";

import { FieldsOfFormOfSimulationWithSelectedAgentNames } from "./fields-of-simulation-player-assignments";

const FIELDS_OF_FORM_OF_SIMULATION = [
  "countOfTrialsRequested",
  "maxTurnsPerPlayer",
  "name",
  "notes",
] as const;
type FieldOfFormOfSimulation = (typeof FIELDS_OF_FORM_OF_SIMULATION)[number];

const InformationAboutSimulationQueue = () => (
  <Alert className="text-muted-foreground" role="note">
    <AlertDescription>
      The simulation is added to the global FIFO queue automatically.
    </AlertDescription>
  </Alert>
);

interface PropsOfFormOfSimulationForCreation {
  defaultValues: ValuesOfFormOfSimulation;
  idOfVariant: string;
  mode: "create";
  onCancel: () => Promise<unknown>;
  onSuccess: (simulation: ResponseOfSimulationCreation) => Promise<unknown>;
  registeredAgentNames: readonly string[];
  submit: (values: ValuesOfFormOfSimulation) => Promise<ResponseOfSimulationCreation>;
}

const FormOfSimulationForCreation = ({
  defaultValues,
  idOfVariant,
  mode,
  onCancel,
  onSuccess,
  registeredAgentNames,
  submit,
}: PropsOfFormOfSimulationForCreation) => {
  const idOfPlayerAssignments = useId();
  const form = useFormOfEntity<
    ValuesOfFormOfSimulation,
    ResponseOfSimulationCreation,
    FieldOfFormOfSimulation
  >({
    allowedFields: FIELDS_OF_FORM_OF_SIMULATION,
    defaultValues,
    getNameOfRecord: (simulation) => simulation.name,
    mode,
    namesOfEntity: DEFINITION_OF_SIMULATION.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_SIMULATION,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        mode={mode}
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
      >
        <FieldsOfFormOfSimulationWithSelectedAgentNames
          form={form}
          idOfPlayerAssignments={idOfPlayerAssignments}
          idOfVariant={idOfVariant}
          registeredAgentNames={registeredAgentNames}
        />

        <InformationAboutSimulationQueue />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

interface PropsOfFormOfSimulationForEdition {
  defaultValues: ValuesOfFormOfSimulationAnnotations;
  mode: "edit";
  onCancel: () => Promise<unknown>;
  onSuccess: (simulation: ResponseOfSimulationUpdate) => Promise<unknown>;
  submit: (values: ValuesOfFormOfSimulationAnnotations) => Promise<ResponseOfSimulationUpdate>;
}

const FormOfSimulationForEdition = ({
  defaultValues,
  mode,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfSimulationForEdition) => {
  const form = useFormOfEntity<
    ValuesOfFormOfSimulationAnnotations,
    ResponseOfSimulationUpdate,
    FieldOfFormOfSimulationAnnotations
  >({
    allowedFields: FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
    defaultValues,
    getNameOfRecord: (simulation) => simulation.name,
    mode,
    namesOfEntity: DEFINITION_OF_SIMULATION.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        mode={mode}
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
      >
        <FieldSetOfForm title="Definitions">
          <form.AppField name="name">
            {(field) => (
              <field.FieldForText
                label="Name"
                maxGraphemes={RULES_OF_SIMULATION.name.maxGraphemes}
                required
              />
            )}
          </form.AppField>
          <form.AppField name="notes">
            {(field) => (
              <field.FieldForTextarea
                label="Notes"
                maxGraphemes={RULES_OF_SIMULATION.notes.maxGraphemes}
                placeholder="Add context about this simulation…"
              />
            )}
          </form.AppField>
        </FieldSetOfForm>
      </form.FormOfEntity>
    </form.AppForm>
  );
};

type PropsOfFormOfSimulation =
  | PropsOfFormOfSimulationForCreation
  | PropsOfFormOfSimulationForEdition;

const FormOfSimulation = (props: PropsOfFormOfSimulation) => {
  if (props.mode === "create") {
    return (
      <FormOfSimulationForCreation
        defaultValues={props.defaultValues}
        idOfVariant={props.idOfVariant}
        mode="create"
        onCancel={props.onCancel}
        onSuccess={props.onSuccess}
        registeredAgentNames={props.registeredAgentNames}
        submit={props.submit}
      />
    );
  }

  return (
    <FormOfSimulationForEdition
      defaultValues={props.defaultValues}
      mode="edit"
      onCancel={props.onCancel}
      onSuccess={props.onSuccess}
      submit={props.submit}
    />
  );
};

export { FormOfSimulation };
