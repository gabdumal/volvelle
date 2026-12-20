import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";

import { FieldSetOfSimulationAgentParticipant } from "./field-set-of-simulation-agent-participant";
import { FieldsOfSimulationDefinitions } from "./fields-of-simulation-definitions";

interface PropsOfFieldsOfSimulationAgentParticipants {
  idOfAgentParticipants: string;
  registeredAgentNames: readonly string[];
}

const DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_AGENT_PARTICIPANTS: PropsOfFieldsOfSimulationAgentParticipants =
  {
    idOfAgentParticipants: "agent-participants",
    registeredAgentNames: [],
  };

const FieldsOfSimulationAgentParticipants = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_AGENT_PARTICIPANTS,
  render: function render({ form, idOfAgentParticipants, registeredAgentNames }) {
    const optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[] = registeredAgentNames.map(
      (registeredName) => ({ label: registeredName, value: registeredName }),
    );

    return (
      <FieldSetOfForm title="Participants">
        <form.AppField mode="array" name="agents">
          {(agentsField) => (
            <>
              {agentsField.state.value.map((_value, index) => {
                return (
                  <FieldSetOfSimulationAgentParticipant
                    form={form}
                    idOfAgentParticipants={idOfAgentParticipants}
                    index={index}
                    optionsOfRegisteredAgents={optionsOfRegisteredAgents}
                  />
                );
              })}
            </>
          )}
        </form.AppField>
      </FieldSetOfForm>
    );
  },
});

interface PropsOfFieldsOfFormOfSimulationWithSelectedAgentNames {
  idOfAgentParticipants: string;
  registeredAgentNames: readonly string[];
}

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION_WITH_SELECTED_AGENT_NAMES: PropsOfFieldsOfFormOfSimulationWithSelectedAgentNames =
  {
    idOfAgentParticipants: "agent-participants",
    registeredAgentNames: [],
  };

const FieldsOfFormOfSimulationWithSelectedAgentNames = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION_WITH_SELECTED_AGENT_NAMES,
  render: function render({ form, idOfAgentParticipants, registeredAgentNames }) {
    return (
      <>
        <FieldsOfSimulationDefinitions form={form} />

        <FieldsOfSimulationAgentParticipants
          form={form}
          idOfAgentParticipants={idOfAgentParticipants}
          registeredAgentNames={registeredAgentNames}
        />
      </>
    );
  },
});

export { FieldsOfFormOfSimulationWithSelectedAgentNames };
