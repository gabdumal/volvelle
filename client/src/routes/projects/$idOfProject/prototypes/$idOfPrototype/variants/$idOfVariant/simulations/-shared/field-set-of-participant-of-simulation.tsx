import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { NUMBER_OF_FIRST_PARTICIPANT } from "@/features/simulations/model/constants-of-simulation";
import {
  type OptionOfSelectWithLabel,
  SelectWithLabel,
} from "@/shared/components/collections/select-with-label";
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/shared/components/ui/field";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

interface PropsOfFieldSetOfParticipantOfSimulation {
  indexOfParticipantInForm: number;
  numberOfParticipant: number;
  optionsOfRegisteredAgentStrategies: readonly OptionOfSelectWithLabel[];
  prefixOfIdsForParticipantFields: string;
}

const DEFAULT_PROPS_OF_FIELD_SET_OF_PARTICIPANT_OF_SIMULATION: PropsOfFieldSetOfParticipantOfSimulation =
  {
    indexOfParticipantInForm: INDEX_OF_FIRST,
    numberOfParticipant: NUMBER_OF_FIRST_PARTICIPANT,
    optionsOfRegisteredAgentStrategies: [],
    prefixOfIdsForParticipantFields: "participants",
  };

const FieldSetOfParticipantOfSimulation = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELD_SET_OF_PARTICIPANT_OF_SIMULATION,
  render: function render({
    form,
    indexOfParticipantInForm,
    numberOfParticipant,
    optionsOfRegisteredAgentStrategies,
    prefixOfIdsForParticipantFields,
  }) {
    const idOfRegisteredAgentStrategySelect = `${prefixOfIdsForParticipantFields}-registered-strategy-${numberOfParticipant}`;
    const idOfRegisteredAgentStrategyError = `${idOfRegisteredAgentStrategySelect}-error`;
    const pathOfRegisteredAgentStrategyName =
      `participants[${indexOfParticipantInForm}].registeredAgentStrategyName` as const;

    return (
      <FieldSet className="flex-row flex-wrap items-start">
        <FieldLegend variant="label">
          Participant <span className="tabular-nums">{numberOfParticipant}</span>
        </FieldLegend>

        <div className="min-w-0 flex-1 basis-92">
          <form.AppField name={pathOfRegisteredAgentStrategyName}>
            {(field) => {
              const errors = getMessagesOfFieldErrors(field.state.meta.errors);
              const hasErrors = errors.length > EMPTY;

              return (
                <Field data-invalid={hasErrors}>
                  <FieldLabel htmlFor={idOfRegisteredAgentStrategySelect}>
                    Agent strategy
                  </FieldLabel>

                  <SelectWithLabel
                    {...(hasErrors ? { "aria-describedby": idOfRegisteredAgentStrategyError } : {})}
                    aria-invalid={hasErrors}
                    ariaLabel={`Agent for participant ${numberOfParticipant}`}
                    className="w-full"
                    id={idOfRegisteredAgentStrategySelect}
                    onBlur={field.handleBlur}
                    onValueChange={(value) => {
                      field.handleChange(value ?? "");
                    }}
                    options={optionsOfRegisteredAgentStrategies}
                    placeholder="Choose an agent"
                    value={field.state.value}
                  />

                  <FieldError
                    errors={errors.map((message) => ({ message }))}
                    id={idOfRegisteredAgentStrategyError}
                  />
                </Field>
              );
            }}
          </form.AppField>
        </div>
      </FieldSet>
    );
  },
});

export { FieldSetOfParticipantOfSimulation };
