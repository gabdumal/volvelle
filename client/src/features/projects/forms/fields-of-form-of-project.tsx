import { DEFAULT_VALUES_OF_FORM_OF_PROJECT } from "@/features/projects/forms/form-of-project.schema";
import { RULES_OF_PROJECT } from "@/shared/api/generated/projects/rules";
import { withForm } from "@/shared/forms/create-app-form";

const FIELDS_OF_FORM_OF_PROJECT = ["name", "notes"] as const;
type FieldOfFormOfProject = (typeof FIELDS_OF_FORM_OF_PROJECT)[number];

const FieldsOfFormOfProject = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_PROJECT,
  render: function render({ form }) {
    return (
      <>
        <form.AppField name="name">
          {(field) => (
            <field.TextField
              label="Name"
              maxGraphemes={RULES_OF_PROJECT.name.maxGraphemes}
              placeholder="My game design project"
              required
            />
          )}
        </form.AppField>
        <form.AppField name="notes">
          {(field) => (
            <field.TextareaField
              label="Notes"
              maxGraphemes={RULES_OF_PROJECT.notes.maxGraphemes}
              placeholder="What is this project about?"
            />
          )}
        </form.AppField>
      </>
    );
  },
});

export { FIELDS_OF_FORM_OF_PROJECT, FieldsOfFormOfProject };
export type { FieldOfFormOfProject };
