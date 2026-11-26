import type { ReactNode } from "react";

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
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfProject {
  breadcrumbs?: ReactNode;
  defaultValues: ValuesOfFormOfProject;
  mode: "create" | "edit";
  onSuccess: (project: DtoOfProject) => Promise<unknown>;
  submit: (values: ValuesOfFormOfProject) => Promise<DtoOfProject>;
  subtitle: string;
}

const FormOfProject = ({
  breadcrumbs,
  defaultValues,
  mode,
  onSuccess,
  submit,
  subtitle,
}: PropsOfFormOfProject) => {
  const form = useFormForEntity<ValuesOfFormOfProject, DtoOfProject, FieldOfFormOfProject>({
    allowedFields: FIELDS_OF_FORM_OF_PROJECT,
    defaultValues,
    getServerFieldError: (error) =>
      error instanceof ApiErrorOfProject
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode,
    namesOfEntity: DEFINITION_OF_PROJECT.names,
    onSuccess,
    submit,
    validator: VALIDATOR_OF_FORM_OF_PROJECT,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        breadcrumbs={breadcrumbs}
        mode={mode}
        namesOfEntity={DEFINITION_OF_PROJECT.names}
        subtitle={subtitle}
      >
        <FieldsOfFormOfProject form={form} />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { FormOfProject };
