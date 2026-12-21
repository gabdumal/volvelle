import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import {
  MAXIMUM_VALUE_OF_I32,
  MAXIMUM_VALUE_OF_U32,
  MINIMUM_POSITIVE_VALUE,
} from "@/features/simulations/model/constants-of-simulation";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";

const FieldsOfSimulationDefinitions = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  render: function render({ form }) {
    return (
      <FieldSetOfForm title="Definitions">
        <form.AppField name="name">
          {(field) => (
            <field.FieldForText
              label="Name"
              maxGraphemes={RULES_OF_SIMULATION.name.maxGraphemes}
              placeholder="Baseline matchup"
              required
            />
          )}
        </form.AppField>

        <form.AppField name="notes">
          {(field) => (
            <field.FieldForTextarea
              label="Notes"
              maxGraphemes={RULES_OF_SIMULATION.notes.maxGraphemes}
              placeholder="Describe the purpose of this simulation…"
            />
          )}
        </form.AppField>

        <div className="flex flex-wrap items-start gap-[inherit]">
          <div className="min-w-0 flex-1 basis-92">
            <form.AppField name="countOfTrialsRequested">
              {(field) => (
                <field.FieldForNumber
                  label="Number of trials"
                  max={MAXIMUM_VALUE_OF_U32}
                  min={MINIMUM_POSITIVE_VALUE}
                  required
                  step={MINIMUM_POSITIVE_VALUE}
                />
              )}
            </form.AppField>
          </div>

          <div className="min-w-0 flex-1 basis-92">
            <form.AppField name="maxTurnsPerPlayer">
              {(field) => (
                <field.FieldForNumber
                  label="Maximum turns per player"
                  max={MAXIMUM_VALUE_OF_I32}
                  min={MINIMUM_POSITIVE_VALUE}
                  placeholder="No limit"
                  step={MINIMUM_POSITIVE_VALUE}
                />
              )}
            </form.AppField>
          </div>
        </div>
      </FieldSetOfForm>
    );
  },
});

export { FieldsOfSimulationDefinitions };
