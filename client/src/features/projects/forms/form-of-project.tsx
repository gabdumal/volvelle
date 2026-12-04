import type { ReactNode } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { ErrorFromProjectApi } from "@/features/projects/api/api-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import {
  FIELDS_OF_FORM_OF_PROJECT,
  type FieldOfFormOfProject,
  FieldsOfFormOfProject,
} from "@/features/projects/forms/fields-of-form-of-project";
import {
  SCHEMA_OF_FORM_OF_PROJECT,
  type ValuesOfFormOfProject,
} from "@/features/projects/forms/schema-of-form-of-project";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfProject {
  breadcrumbs?: ReactNode;
  defaultValues: ValuesOfFormOfProject;
  mode: "create" | "edit";
  onCancel: () => Promise<unknown>;
  onSuccess: (project: DtoOfProject) => Promise<unknown>;
  submit: (values: ValuesOfFormOfProject) => Promise<DtoOfProject>;
  subtitle?: string;
}

const FormOfProject = ({
  breadcrumbs,
  defaultValues,
  mode,
  onCancel,
  onSuccess,
  submit,
  subtitle,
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
      <form.PageForEntityForm
        breadcrumbs={breadcrumbs}
        mode={mode}
        namesOfEntity={DEFINITION_OF_PROJECT.names}
        onCancel={onCancel}
        subtitle={subtitle}
      >
        <FieldsOfFormOfProject form={form} />
      </form.PageForEntityForm>
    </form.AppForm>
  );
};

export { FormOfProject };
