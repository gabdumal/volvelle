import type { Prototype } from "@/entities/entity-types";

import {
  FIELDS_OF_ENTITY_DETAILS,
  FIELD_MAP_OF_ENTITY_DETAILS,
  type FieldOfEntityDetails,
  FieldsOfEntityDetails,
  getDefaultValuesOfEntityDetails,
} from "@/entities/components/fields-of-entity-details";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { ApiErrorOfPrototype } from "@/features/prototypes/api/prototype.api";
import { useUpdateMutationOfPrototype } from "@/features/prototypes/api/prototype.mutations";
import {
  SCHEMA_OF_PROTOTYPE_DETAILS,
  type ValuesOfPrototypeEditForm,
} from "@/features/prototypes/forms/prototype-form.schema";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";

const EditFormOfPrototype = ({ prototype }: { prototype: Prototype }) => {
  const mutation = useUpdateMutationOfPrototype();
  const form = useFormOfEntity<ValuesOfPrototypeEditForm, Prototype, FieldOfEntityDetails>({
    allowedFields: FIELDS_OF_ENTITY_DETAILS,
    defaultValues: getDefaultValuesOfEntityDetails(prototype),
    definition: DEFINITION_OF_PROTOTYPE,
    getServerFieldError: (error) =>
      error instanceof ApiErrorOfPrototype ? { field: error.field, message: error.message } : null,
    mode: "edit",
    navigateOnSuccess: async ({ entity, navigate, routeRegistry }) => {
      await navigate({
        params: { idOfProject: entity.idOfProject, idOfPrototype: entity.id },
        to: routeRegistry.projects.prototypes.detail.to,
      });
    },
    submit: async (value) => await mutation.mutateAsync({ id: prototype.id, ...value }),
    validator: SCHEMA_OF_PROTOTYPE_DETAILS,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        definition={DEFINITION_OF_PROTOTYPE}
        mode="edit"
        subtitle={`Update this ${getNameOfEntity(DEFINITION_OF_PROTOTYPE)}'s name and description.`}
      >
        <FieldsOfEntityDetails
          fields={FIELD_MAP_OF_ENTITY_DETAILS}
          form={form}
          maxGraphemes={DEFINITION_OF_PROTOTYPE.rules.description.maxGraphemes}
        />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { EditFormOfPrototype };
