import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";

import { ErrorFromProjectApi } from "@/features/projects/data-access/api-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import {
  DEFAULT_VALUES_OF_FORM_OF_PROJECT,
  SCHEMA_OF_FORM_OF_PROJECT,
  type ValuesOfFormOfProject,
} from "@/features/projects/forms/schemas/schema-of-form-of-project";
import { RULES_OF_PROJECT } from "@/shared/api/generated/projects/rules";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";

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

interface PropsOfFormOfProject {
  defaultValues: ValuesOfFormOfProject;
  mode: "create" | "edit";
  onCancel: () => Promise<unknown>;
  onSuccess: (project: ResponseOfProjectDetails) => Promise<unknown>;
  submit: (values: ValuesOfFormOfProject) => Promise<ResponseOfProjectDetails>;
}

const FormOfProject = ({
  defaultValues,
  mode,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfProject) => {
  const form = useFormOfEntity<
    ValuesOfFormOfProject,
    ResponseOfProjectDetails,
    FieldOfFormOfProject
  >({
    allowedFields: FIELDS_OF_FORM_OF_PROJECT,
    defaultValues,
    getNameOfRecord: (project) => project.name,
    getServerFieldError: (error) =>
      error instanceof ErrorFromProjectApi
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode,
    namesOfEntity: DEFINITION_OF_PROJECT.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_PROJECT,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        mode={mode}
        namesOfEntity={DEFINITION_OF_PROJECT.names}
        onCancel={onCancel}
      >
        <FieldsOfFormOfProject form={form} />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { FormOfProject };
