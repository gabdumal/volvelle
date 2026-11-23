import { useRouteRegistry } from "@app/router/route-registry-context";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { ApiErrorOfPrototype } from "@features/prototypes/api/prototype.api";
import { useCreateMutationOfPrototype } from "@features/prototypes/api/prototype.mutations";
import { InputForLudemeOfPrototype } from "@features/prototypes/components/input-for-ludeme-of-prototype";
import { SCHEMA_OF_PROTOTYPE_CREATION } from "@features/prototypes/forms/prototype-form.schema";
import { toast } from "@shared/components/ui/toast";
import { useAppForm } from "@shared/forms/create-app-form";
import { getMessagesOfFieldErrors } from "@shared/forms/field-errors";
import { applyServerFieldError } from "@shared/forms/server-field-errors";
import { getMessageOfError } from "@shared/lib/errors";
import { capitalizeFirst } from "@shared/lib/strings";
import { useNavigate } from "@tanstack/react-router";

import {
  FIELDS_OF_ENTITY_DETAILS,
  FIELD_MAP_OF_ENTITY_DETAILS,
  FieldsOfEntityDetails,
} from "@/entities/components/fields-of-entity-details";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const CreateFormOfPrototype = ({ idOfProject }: { idOfProject: string }) => {
  const navigate = useNavigate();
  const routeRegistry = useRouteRegistry();
  const mutation = useCreateMutationOfPrototype();
  const form = useAppForm({
    defaultValues: { description: "", ludeme: "", name: "" },
    onSubmit: async ({ value }) => {
      try {
        const prototype = await mutation.mutateAsync({ ...value, idOfProject });
        toast.add({
          description: `“${prototype.name}” was created.`,
          title: `${capitalizeFirst(PROTOTYPE_DEFINITION.names.singular)} created`,
          type: "success",
        });
        await navigate({
          params: { idOfProject, idOfPrototype: prototype.id },
          to: routeRegistry.projects.prototypes.detail.to,
        });
      } catch (error) {
        if (error instanceof ApiErrorOfPrototype) {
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
          description: getMessageOfError(error, "An unexpected error occurred."),
          title: `Could not create ${PROTOTYPE_DEFINITION.names.singular}`,
          type: "error",
        });
      }
    },
    validators: { onSubmit: SCHEMA_OF_PROTOTYPE_CREATION },
  });

  return (
    <form.AppForm>
      <form.EntityForm mode="create">
        <FieldsOfEntityDetails
          fields={FIELD_MAP_OF_ENTITY_DETAILS}
          form={form}
          maxGraphemes={PROTOTYPE_DEFINITION.rules.description.maxGraphemes}
        />
        <form.Field name="ludeme">
          {(field) => (
            <InputForLudemeOfPrototype
              error={getMessagesOfFieldErrors(field.state.meta.errors).join("; ")}
              onChange={(value) => {
                field.handleChange(value);
              }}
              value={field.state.value}
            />
          )}
        </form.Field>
      </form.EntityForm>
    </form.AppForm>
  );
};

export { CreateFormOfPrototype };
