import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { AGENT_NUMBER_OFFSET } from "@/features/simulations/model/constants-of-simulation";
import {
  type OptionOfSelectWithLabel,
  SelectWithLabel,
} from "@/shared/components/collections/select-with-label";
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/shared/components/ui/field";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldSetOfSimulationAgentParticipant {
  idOfAgentParticipants: string;
  index: number;
  optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[];
}

const DEFAULT_PROPS_OF_FIELD_SET_OF_SIMULATION_AGENT_PARTICIPANT: PropsOfFieldSetOfSimulationAgentParticipant =
  {
    idOfAgentParticipants: "agent-participants",
    index: EMPTY,
    optionsOfRegisteredAgents: [],
  };

const FieldSetOfSimulationAgentParticipant = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELD_SET_OF_SIMULATION_AGENT_PARTICIPANT,
  render: function render({ form, idOfAgentParticipants, index, optionsOfRegisteredAgents }) {
    const numberOfAgent = index + AGENT_NUMBER_OFFSET;
    const idOfAgentSelect = `${idOfAgentParticipants}-agent-${numberOfAgent}`;
    const idOfError = `${idOfAgentSelect}-error`;
    const nameOfAgent = `agents[${index}].registeredAgentName` as const;

    return (
      <FieldSet className="flex-row flex-wrap items-start">
        <FieldLegend variant="label">
          Participant <span className="tabular-nums">{numberOfAgent}</span>
        </FieldLegend>

        <div className="min-w-0 flex-1 basis-92">
          <form.AppField name={nameOfAgent}>
            {(field) => {
              const errors = getMessagesOfFieldErrors(field.state.meta.errors);
              const hasErrors = errors.length > EMPTY;

              return (
                <Field data-invalid={hasErrors}>
                  <FieldLabel htmlFor={idOfAgentSelect}>Strategy</FieldLabel>

                  <SelectWithLabel
                    {...(hasErrors ? { "aria-describedby": idOfError } : {})}
                    aria-invalid={hasErrors}
                    ariaLabel={`Strategy for agent participant ${numberOfAgent}`}
                    className="w-full"
                    id={idOfAgentSelect}
                    onBlur={field.handleBlur}
                    onValueChange={(value) => {
                      field.handleChange(value ?? "");
                    }}
                    options={optionsOfRegisteredAgents}
                    placeholder="Choose an agent"
                    value={field.state.value}
                  />

                  <FieldError errors={errors.map((message) => ({ message }))} id={idOfError} />
                </Field>
              );
            }}
          </form.AppField>
        </div>
      </FieldSet>
    );
  },
});

export { FieldSetOfSimulationAgentParticipant };
