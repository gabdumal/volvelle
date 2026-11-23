import type { Project } from "@/entities/entity-types";

import {
  FIELDS_OF_ENTITY_DETAILS,
  FIELD_MAP_OF_ENTITY_DETAILS,
  type FieldOfEntityDetails,
  FieldsOfEntityDetails,
  getDefaultValuesOfEntityDetails,
} from "@/entities/components/fields-of-entity-details";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { ApiErrorOfProject } from "@/features/projects/api/project.api";
import { useUpdateMutationOfProject } from "@/features/projects/api/project.mutations";
import {
  SCHEMA_OF_PROJECT_FORM,
  type ValuesOfProjectForm,
} from "@/features/projects/forms/project-form.schema";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";

const EditFormOfProject = ({ project }: { project: Project }) => {
  const mutation = useUpdateMutationOfProject();
  const form = useFormOfEntity<ValuesOfProjectForm, Project, FieldOfEntityDetails>({
    allowedFields: FIELDS_OF_ENTITY_DETAILS,
    defaultValues: getDefaultValuesOfEntityDetails(project),
    definition: DEFINITION_OF_PROJECT,
    getServerFieldError: (error) =>
      error instanceof ApiErrorOfProject ? { field: error.field, message: error.message } : null,
    mode: "edit",
    navigateOnSuccess: async ({ entity, navigate, routeRegistry }) => {
      await navigate({
        params: { idOfProject: entity.id },
        to: routeRegistry.projects.detail.to,
      });
    },
    submit: async (value) => await mutation.mutateAsync({ id: project.id, ...value }),
    validator: SCHEMA_OF_PROJECT_FORM,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        definition={DEFINITION_OF_PROJECT}
        mode="edit"
        subtitle={`Update this ${getNameOfEntity(DEFINITION_OF_PROJECT)}'s name and description.`}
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

export { EditFormOfProject };
