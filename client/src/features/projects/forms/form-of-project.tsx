import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { ErrorFromProjectApi } from "@/features/projects/data-access/api-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import {
  FIELDS_OF_FORM_OF_PROJECT,
  type FieldOfFormOfProject,
  FieldsOfFormOfProject,
} from "@/features/projects/forms/fields/fields-of-form-of-project";
import {
  SCHEMA_OF_FORM_OF_PROJECT,
  type ValuesOfFormOfProject,
} from "@/features/projects/forms/schemas/schema-of-form-of-project";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfProject {
  defaultValues: ValuesOfFormOfProject;
  mode: "create" | "edit";
  onCancel: () => Promise<unknown>;
  onSuccess: (project: DtoOfProject) => Promise<unknown>;
  submit: (values: ValuesOfFormOfProject) => Promise<DtoOfProject>;
}

const FormOfProject = ({
  defaultValues,
  mode,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfProject) => {
  const form = useFormForEntity<ValuesOfFormOfProject, DtoOfProject, FieldOfFormOfProject>({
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
      <form.FormForEntity
        mode={mode}
        namesOfEntity={DEFINITION_OF_PROJECT.names}
        onCancel={onCancel}
      >
        <FieldsOfFormOfProject form={form} />
      </form.FormForEntity>
    </form.AppForm>
  );
};

export { FormOfProject };
