import type { Project, Prototype } from "@/entities/entity-types";

import {
  DEFAULT_VALUES_OF_ENTITY_DETAILS,
  FIELDS_OF_ENTITY_DETAILS,
  FIELD_MAP_OF_ENTITY_DETAILS,
  type FieldOfEntityDetails,
  FieldsOfEntityDetails,
} from "@/entities/components/fields-of-entity-details";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { ApiErrorOfPrototype } from "@/features/prototypes/api/prototype.api";
import { useCreateMutationOfPrototype } from "@/features/prototypes/api/prototype.mutations";
import { InputForLudemeOfPrototype } from "@/features/prototypes/components/input-for-ludeme-of-prototype";
import {
  SCHEMA_OF_PROTOTYPE_CREATION,
  type ValuesOfPrototypeCreationForm,
} from "@/features/prototypes/forms/prototype-form.schema";
import { getMessagesOfFieldErrors } from "@/shared/forms/field-errors";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";

const CreateFormOfPrototype = ({ project }: { project: Project }) => {
  const mutation = useCreateMutationOfPrototype();
  const form = useFormOfEntity<ValuesOfPrototypeCreationForm, Prototype, FieldOfEntityDetails>({
    allowedFields: FIELDS_OF_ENTITY_DETAILS,
    defaultValues: { ...DEFAULT_VALUES_OF_ENTITY_DETAILS, ludeme: "" },
    definition: DEFINITION_OF_PROTOTYPE,
    getServerFieldError: (error) =>
      error instanceof ApiErrorOfPrototype ? { field: error.field, message: error.message } : null,
    mode: "create",
    navigateOnSuccess: async ({ entity, navigate, routeRegistry }) => {
      await navigate({
        params: { idOfProject: project.id, idOfPrototype: entity.id },
        to: routeRegistry.projects.prototypes.detail.to,
      });
    },
    submit: async (value) => await mutation.mutateAsync({ ...value, idOfProject: project.id }),
    validator: SCHEMA_OF_PROTOTYPE_CREATION,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        definition={DEFINITION_OF_PROTOTYPE}
        mode="create"
        subtitle={`Create a source ${getNameOfEntity(DEFINITION_OF_PROTOTYPE)} for ${project.name}.`}
      >
        <FieldsOfEntityDetails
          fields={FIELD_MAP_OF_ENTITY_DETAILS}
          form={form}
          maxGraphemes={DEFINITION_OF_PROTOTYPE.rules.description.maxGraphemes}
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
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { CreateFormOfPrototype };
