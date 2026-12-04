import { DEFAULT_VALUES_OF_FORM_OF_PROJECT } from "@/features/projects/forms/schemas/schema-of-form-of-project";
import { RULES_OF_PROJECT } from "@/shared/api/generated/projects/rules";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";

const FIELDS_OF_FORM_OF_PROJECT = ["name", "notes"] as const;
type FieldOfFormOfProject = (typeof FIELDS_OF_FORM_OF_PROJECT)[number];

const FieldsOfFormOfProject = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_PROJECT,
  render: function render({ form }) {
    return (
      <FieldSetOfForm title="Definitions">
        <form.AppField name="name">
          {(field) => (
            <field.FieldForText
              label="Name"
              maxGraphemes={RULES_OF_PROJECT.name.maxGraphemes}
              placeholder="My game design project"
              required
            />
          )}
        </form.AppField>
        <form.AppField name="notes">
          {(field) => (
            <field.FieldForTextarea
              label="Notes"
              maxGraphemes={RULES_OF_PROJECT.notes.maxGraphemes}
              placeholder="What is this project about?"
            />
          )}
        </form.AppField>
      </FieldSetOfForm>
    );
  },
});

export { FIELDS_OF_FORM_OF_PROJECT, FieldsOfFormOfProject };
export type { FieldOfFormOfProject };
