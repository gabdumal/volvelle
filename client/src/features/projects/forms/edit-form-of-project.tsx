import type { Project } from "@entities/entity-types";

import { useRouteRegistry } from "@app/router/route-registry-context";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { ApiErrorOfProject } from "@features/projects/api/project.api";
import { useUpdateMutationOfProject } from "@features/projects/api/project.mutations";
import { SCHEMA_OF_PROJECT_FORM } from "@features/projects/forms/project-form.schema";
import { toast } from "@shared/components/ui/toast";
import { useAppForm } from "@shared/forms/create-app-form";
import { applyServerFieldError } from "@shared/forms/server-field-errors";
import { getMessageOfError } from "@shared/lib/errors";
import { capitalizeFirst } from "@shared/lib/strings";
import { useNavigate } from "@tanstack/react-router";

import {
  FIELDS_OF_ENTITY_DETAILS,
  FIELD_MAP_OF_ENTITY_DETAILS,
  FieldsOfEntityDetails,
} from "@/entities/components/fields-of-entity-details";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const EditFormOfProject = ({ project }: { project: Project }) => {
  const mutation = useUpdateMutationOfProject();
  const navigate = useNavigate();
  const routeRegistry = useRouteRegistry();
  const form = useAppForm({
    defaultValues: { description: project.description, name: project.name },
    onSubmit: async ({ value }) => {
      try {
        const updated = await mutation.mutateAsync({ id: project.id, ...value });
        toast.add({
          description: `“${updated.name}” has been updated successfully.`,
          title: `${capitalizeFirst(PROJECT_DEFINITION.names.singular)} updated`,
          type: "success",
        });
        try {
          await navigate({
            params: { idOfProject: updated.id },
            to: routeRegistry.projects.detail.to,
          });
        } catch {
          toast.add({
            description:
              `The “${updated.name}” ${PROJECT_DEFINITION.names.singular} was updated, but navigation failed. ` +
              `Please return to its details page.`,
            title: "Navigation failed",
            type: "error",
          });
        }
      } catch (error) {
        if (error instanceof ApiErrorOfProject) {
          const hasFieldError = applyServerFieldError({
            allowedFields: FIELDS_OF_ENTITY_DETAILS,
            field: error.field,
            message: error.message,
            setFieldError: (field, message) => {
              form.setFieldMeta(field, (previous) => ({
                ...previous,
                errorMap: { ...previous.errorMap, onServer: message },
              }));
            },
          });

          if (hasFieldError) {
            return;
          }
        }

        toast.add({
          description: getMessageOfError(
            error,
            `An unexpected error occurred while updating the ${PROJECT_DEFINITION.names.singular}. Please try again.`,
          ),
          title: `Unable to update the ${PROJECT_DEFINITION.names.singular}`,
          type: "error",
        });
      }
    },
    validators: { onSubmit: SCHEMA_OF_PROJECT_FORM },
  });

  return (
    <form.AppForm>
      <form.EntityForm mode="edit">
        <FieldsOfEntityDetails
          fields={FIELD_MAP_OF_ENTITY_DETAILS}
          form={form}
          maxGraphemes={PROJECT_DEFINITION.rules.description.maxGraphemes}
        />
      </form.EntityForm>
    </form.AppForm>
  );
};

export { EditFormOfProject };
