import type { ReactNode } from "react";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { useUpdateAnnotationsMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import {
  FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type FieldOfFormOfSimulationAnnotations,
  SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type ValuesOfFormOfSimulationAnnotations,
  getValuesOfFormOfSimulationAnnotations,
} from "@/features/simulations/forms/schema-of-form-of-simulation-annotations";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { FieldSetOfForm } from "@/shared/forms/components/field-set-of-form";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfSimulationAnnotations {
  breadcrumbs?: ReactNode;
  onCancel: () => Promise<unknown>;
  onSuccess: (simulation: DtoOfSimulation) => Promise<unknown>;
  simulation: DtoOfSimulation;
}

const FormOfSimulationAnnotations = ({
  breadcrumbs,
  onCancel,
  onSuccess,
  simulation,
}: PropsOfFormOfSimulationAnnotations) => {
  const mutation = useUpdateAnnotationsMutationOfSimulation();
  const form = useFormForEntity<
    ValuesOfFormOfSimulationAnnotations,
    DtoOfSimulation,
    FieldOfFormOfSimulationAnnotations
  >({
    allowedFields: FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
    defaultValues: getValuesOfFormOfSimulationAnnotations(simulation),
    getServerFieldError: () => null,
    mode: "edit",
    namesOfEntity: DEFINITION_OF_SIMULATION.names,
    onSuccess,
    submit: async (values) =>
      await mutation.mutateAsync({
        id: simulation.id,
        name: values.name.trim(),
        notes: values.notes,
      }),
    validator: SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  });

  return (
    <form.AppForm>
      <form.PageForEntityForm
        breadcrumbs={breadcrumbs}
        mode="edit"
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
        subtitle="Update the simulation's name and notes. Its execution configuration and trial history are immutable."
      >
        <FieldSetOfForm
          description="Update the simulation's name and optional notes."
          title="Definitions"
        >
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
      </form.PageForEntityForm>
    </form.AppForm>
  );
};

export { FormOfSimulationAnnotations };
