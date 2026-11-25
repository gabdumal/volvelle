import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { ApiErrorOfProject } from "@/features/projects/api/project.api";
import {
  FIELDS_OF_FORM_OF_PROJECT,
  type FieldOfFormOfProject,
  FieldsOfFormOfProject,
} from "@/features/projects/forms/fields-of-form-of-project";
import {
  VALIDATOR_OF_FORM_OF_PROJECT,
  type ValuesOfFormOfProject,
} from "@/features/projects/forms/form-of-project.schema";
import { NAMES_OF_PROJECT } from "@/shared/api/generated/projects/names";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";

interface PropsOfFormOfProject {
  defaultValues: ValuesOfFormOfProject;
  mode: "create" | "edit";
  onSuccess: (project: DtoOfProject) => Promise<unknown>;
  submit: (values: ValuesOfFormOfProject) => Promise<DtoOfProject>;
  subtitle: string;
}

const FormOfProject = ({
  defaultValues,
  mode,
  onSuccess,
  submit,
  subtitle,
}: PropsOfFormOfProject) => {
  const form = useFormOfEntity<ValuesOfFormOfProject, DtoOfProject, FieldOfFormOfProject>({
    allowedFields: FIELDS_OF_FORM_OF_PROJECT,
    defaultValues,
    getServerFieldError: (error) =>
      error instanceof ApiErrorOfProject
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode,
    namesOfEntity: NAMES_OF_PROJECT,
    onSuccess,
    submit,
    validator: VALIDATOR_OF_FORM_OF_PROJECT,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity mode={mode} namesOfEntity={NAMES_OF_PROJECT} subtitle={subtitle}>
        <FieldsOfFormOfProject form={form} />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { FormOfProject };
