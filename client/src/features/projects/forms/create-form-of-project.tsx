import type { Project } from "@/entities/entity-types";

import {
  DEFAULT_VALUES_OF_ENTITY_DETAILS,
  FIELDS_OF_ENTITY_DETAILS,
  FIELD_MAP_OF_ENTITY_DETAILS,
  type FieldOfEntityDetails,
  FieldsOfEntityDetails,
} from "@/entities/components/fields-of-entity-details";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { ApiErrorOfProject } from "@/features/projects/api/project.api";
import { useCreateMutationOfProject } from "@/features/projects/api/project.mutations";
import {
  SCHEMA_OF_PROJECT_FORM,
  type ValuesOfProjectForm,
} from "@/features/projects/forms/project-form.schema";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";

const CreateFormOfProject = () => {
  const mutation = useCreateMutationOfProject();
  const form = useFormOfEntity<ValuesOfProjectForm, Project, FieldOfEntityDetails>({
    allowedFields: FIELDS_OF_ENTITY_DETAILS,
    defaultValues: DEFAULT_VALUES_OF_ENTITY_DETAILS,
    definition: DEFINITION_OF_PROJECT,
    getServerFieldError: (error) =>
      error instanceof ApiErrorOfProject ? { field: error.field, message: error.message } : null,
    mode: "create",
    navigateOnSuccess: async ({ navigate, routeRegistry }) => {
      await navigate({ to: routeRegistry.projects.root.to });
    },
    submit: async (value) => await mutation.mutateAsync(value),
    validator: SCHEMA_OF_PROJECT_FORM,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        definition={DEFINITION_OF_PROJECT}
        mode="create"
        subtitle="Start a new workspace for your game design and development ideas."
      >
        <FieldsOfEntityDetails
          fields={FIELD_MAP_OF_ENTITY_DETAILS}
          form={form}
          maxGraphemes={DEFINITION_OF_PROJECT.rules.description.maxGraphemes}
        />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { CreateFormOfProject };
