import type { Prototype } from "@entities/entity-types";

import { useRouteRegistry } from "@app/router/route-registry-context";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { ApiErrorOfPrototype } from "@features/prototypes/api/prototype.api";
import { useUpdateMutationOfPrototype } from "@features/prototypes/api/prototype.mutations";
import { SCHEMA_OF_PROTOTYPE_DETAILS } from "@features/prototypes/forms/prototype-form.schema";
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

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const EditFormOfPrototype = ({ prototype }: { prototype: Prototype }) => {
  const navigate = useNavigate();
  const routeRegistry = useRouteRegistry();
  const mutation = useUpdateMutationOfPrototype();
  const form = useAppForm({
    defaultValues: { description: prototype.description, name: prototype.name },
    onSubmit: async ({ value }) => {
      try {
        const updated = await mutation.mutateAsync({ id: prototype.id, ...value });
        toast.add({
          description: `“${updated.name}” was saved.`,
          title: `${capitalizeFirst(PROTOTYPE_DEFINITION.names.singular)} updated`,
          type: "success",
        });
        await navigate({
          params: { idOfProject: updated.idOfProject, idOfPrototype: updated.id },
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
          title: `Could not update ${PROTOTYPE_DEFINITION.names.singular}`,
          type: "error",
        });
      }
    },
    validators: { onSubmit: SCHEMA_OF_PROTOTYPE_DETAILS },
  });

  return (
    <form.AppForm>
      <form.EntityForm mode="edit">
        <FieldsOfEntityDetails
          fields={FIELD_MAP_OF_ENTITY_DETAILS}
          form={form}
          maxGraphemes={PROTOTYPE_DEFINITION.rules.description.maxGraphemes}
        />
      </form.EntityForm>
    </form.AppForm>
  );
};

export { EditFormOfPrototype };
