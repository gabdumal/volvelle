import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import {
  FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type FieldOfFormOfSimulationAnnotations,
  SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type ValuesOfFormOfSimulationAnnotations,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation-annotations";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfSimulationAnnotations {
  defaultValues: ValuesOfFormOfSimulationAnnotations;
  onCancel: () => Promise<unknown>;
  onSuccess: (simulation: DtoOfSimulation) => Promise<unknown>;
  submit: (values: ValuesOfFormOfSimulationAnnotations) => Promise<DtoOfSimulation>;
}

const FormOfSimulationAnnotations = ({
  defaultValues,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfSimulationAnnotations) => {
  const form = useFormForEntity<
    ValuesOfFormOfSimulationAnnotations,
    DtoOfSimulation,
    FieldOfFormOfSimulationAnnotations
  >({
    allowedFields: FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
    defaultValues,
    getNameOfRecord: (updatedSimulation) => updatedSimulation.name,
    mode: "edit",
    namesOfEntity: DEFINITION_OF_SIMULATION.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  });

  return (
    <form.AppForm>
      <form.FormForEntity
        mode="edit"
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
      >
        <FieldSetOfForm title="Definitions">
          <form.AppField name="name">
            {(field) => (
              <field.FieldForText
                label="Simulation name"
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
      </form.FormForEntity>
    </form.AppForm>
  );
};

export { FormOfSimulationAnnotations };
