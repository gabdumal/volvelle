import { useRouteRegistry } from "@app/router/route-registry-context";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { ApiErrorOfProject } from "@features/projects/api/project.api";
import { useCreateMutationOfProject } from "@features/projects/api/project.mutations";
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

const CreateFormOfProject = () => {
  const mutation = useCreateMutationOfProject();
  const navigate = useNavigate();
  const routeRegistry = useRouteRegistry();
  const form = useAppForm({
    defaultValues: { description: "", name: "" },
    onSubmit: async ({ value }) => {
      try {
        const project = await mutation.mutateAsync(value);
        toast.add({
          description: `“${project.name}” has been created successfully.`,
          title: `${capitalizeFirst(PROJECT_DEFINITION.names.singular)} created`,
          type: "success",
        });
        try {
          await navigate({ to: routeRegistry.projects.root.to });
        } catch {
          toast.add({
            description:
              `The “${project.name}” ${PROJECT_DEFINITION.names.singular} was created, but navigation failed. ` +
              `Please return to the ${PROJECT_DEFINITION.names.plural} list.`,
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
            `An unexpected error occurred while creating the ${PROJECT_DEFINITION.names.singular}. Please try again.`,
          ),
          title: `Unable to create the ${PROJECT_DEFINITION.names.singular}`,
          type: "error",
        });
      }
    },
    validators: { onSubmit: SCHEMA_OF_PROJECT_FORM },
  });

  return (
    <form.AppForm>
      <form.EntityForm mode="create">
        <FieldsOfEntityDetails
          fields={FIELD_MAP_OF_ENTITY_DETAILS}
          form={form}
          maxGraphemes={PROJECT_DEFINITION.rules.description.maxGraphemes}
        />
      </form.EntityForm>
    </form.AppForm>
  );
};

export { CreateFormOfProject };
