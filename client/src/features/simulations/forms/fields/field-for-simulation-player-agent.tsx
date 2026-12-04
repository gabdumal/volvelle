import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { PLAYER_NUMBER_OFFSET } from "@/features/simulations/model/constants-of-simulation";
import {
  type OptionOfSelectWithLabel,
  SelectWithLabel,
} from "@/shared/components/collections/select-with-label";
import { Field, FieldContent, FieldError, FieldLabel } from "@/shared/components/ui/field";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldForSimulationPlayerAgent {
  idOfPlayerAssignments: string;
  index: number;
  onAgentSelected: (numberOfPlayer: number, registeredName: string) => void;
  optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[];
}

const handleAgentSelectedByDefault: PropsOfFieldForSimulationPlayerAgent["onAgentSelected"] =
  () => {
    // The default is used only when the field group is rendered without selection tracking.
  };

const DEFAULT_PROPS_OF_FIELD_FOR_SIMULATION_PLAYER_AGENT: PropsOfFieldForSimulationPlayerAgent = {
  idOfPlayerAssignments: "player-assignments",
  index: EMPTY,
  onAgentSelected: handleAgentSelectedByDefault,
  optionsOfRegisteredAgents: [],
};

const FieldForSimulationPlayerAgent = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELD_FOR_SIMULATION_PLAYER_AGENT,
  render: function render({
    form,
    idOfPlayerAssignments,
    index,
    onAgentSelected,
    optionsOfRegisteredAgents,
  }) {
    const numberOfPlayer = index + PLAYER_NUMBER_OFFSET;
    const nameOfAgent = `assignments[${index}].registeredAgentName` as const;
    const idOfAgentSelect = `${idOfPlayerAssignments}-player-${numberOfPlayer}`;
    const idOfError = `${idOfAgentSelect}-error`;

    return (
      <form.AppField name={nameOfAgent}>
        {(field) => {
          const errors = getMessagesOfFieldErrors(field.state.meta.errors);
          const hasErrors = errors.length > EMPTY;

          return (
            <Field data-invalid={hasErrors}>
              <FieldContent>
                <FieldLabel htmlFor={idOfAgentSelect}>Agent</FieldLabel>
              </FieldContent>
              <SelectWithLabel
                {...(hasErrors ? { "aria-describedby": idOfError } : {})}
                aria-invalid={hasErrors}
                ariaLabel={`Agent for player ${numberOfPlayer}`}
                className="w-full"
                id={idOfAgentSelect}
                onBlur={field.handleBlur}
                onValueChange={(value) => {
                  const registeredName = value ?? "";
                  field.handleChange(registeredName);
                  onAgentSelected(numberOfPlayer, registeredName);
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
    );
  },
});

export { FieldForSimulationPlayerAgent };
