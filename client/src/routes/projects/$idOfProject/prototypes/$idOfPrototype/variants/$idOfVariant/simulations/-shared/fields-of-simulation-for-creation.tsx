import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";

import { FieldSetOfParticipantOfSimulation } from "./field-set-of-participant-of-simulation";
import { FieldsOfSimulationDefinitions } from "./fields-of-simulation-definitions";

interface PropsOfFieldsOfSimulationForCreation {
  prefixOfIdsForParticipantFields: string;
  registeredAgentStrategyNames: readonly string[];
}

const DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_FOR_CREATION: PropsOfFieldsOfSimulationForCreation = {
  prefixOfIdsForParticipantFields: "participants",
  registeredAgentStrategyNames: [],
};

const FieldsOfSimulationForCreation = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_FOR_CREATION,
  render: function render({ form, prefixOfIdsForParticipantFields, registeredAgentStrategyNames }) {
    const optionsOfRegisteredAgentStrategies: readonly OptionOfSelectWithLabel[] =
      registeredAgentStrategyNames.map((registeredAgentStrategyName) => ({
        label: registeredAgentStrategyName,
        value: registeredAgentStrategyName,
      }));

    return (
      <>
        <FieldsOfSimulationDefinitions form={form} />

        <FieldSetOfForm title="Participants">
          <form.AppField mode="array" name="participants">
            {(participantsField) => (
              <>
                {participantsField.state.value.map((participant, indexOfParticipantInForm) => (
                  <FieldSetOfParticipantOfSimulation
                    form={form}
                    indexOfParticipantInForm={indexOfParticipantInForm}
                    key={participant.numberOfParticipant}
                    numberOfParticipant={participant.numberOfParticipant}
                    optionsOfRegisteredAgentStrategies={optionsOfRegisteredAgentStrategies}
                    prefixOfIdsForParticipantFields={prefixOfIdsForParticipantFields}
                  />
                ))}
              </>
            )}
          </form.AppField>
        </FieldSetOfForm>
      </>
    );
  },
});

export { FieldsOfSimulationForCreation };
