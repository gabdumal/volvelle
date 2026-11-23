import type { Prototype } from "@entities/entity-types";

import { useRouteRegistry } from "@app/router/route-registry-context";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { ApiErrorOfPrototype } from "@features/prototypes/api/prototype.api";
import { useUpdateMutationOfPrototype } from "@features/prototypes/api/prototype.mutations";
import { SCHEMA_OF_PROTOTYPE_DETAILS } from "@features/prototypes/forms/prototype-form.schema";
import { FIELD_OF_PROTOTYPE } from "@shared/api/generated";
import { ButtonsContainer } from "@shared/components/layout/buttons-container";
import { Button } from "@shared/components/ui/button";
import { Field, FieldGroup } from "@shared/components/ui/field";
import { toast } from "@shared/components/ui/toast";
import { useAppForm } from "@shared/forms/create-app-form";
import { getMessageOfError } from "@shared/lib/errors";
import { capitalizeFirst } from "@shared/lib/strings";
import { useNavigate } from "@tanstack/react-router";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

type FieldOfPrototypeForm = typeof FIELD_OF_PROTOTYPE.NAME | typeof FIELD_OF_PROTOTYPE.DESCRIPTION;

const editableFieldsOfForm: ReadonlySet<string> = new Set<FieldOfPrototypeForm>([
  FIELD_OF_PROTOTYPE.NAME,
  FIELD_OF_PROTOTYPE.DESCRIPTION,
]);

const isFieldOfPrototypeForm = (field: string): field is FieldOfPrototypeForm =>
  editableFieldsOfForm.has(field);

const descriptionPlaceholder =
  "Tabletop game for 2 players, on a square board of 8x8 slots. " +
  "Each player has a specific set of pieces.";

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
          if (typeof error.field === "string") {
            if (isFieldOfPrototypeForm(error.field)) {
              form.setFieldMeta(error.field, (previous) => ({
                ...previous,
                errorMap: { ...previous.errorMap, onServer: error.message },
              }));
              return;
            }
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
    <form
      aria-busy={form.state.isSubmitting}
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit().catch((error: unknown) => {
          toast.add({
            description: getMessageOfError(error, "An unexpected error occurred."),
            title: "Form submission failed",
            type: "error",
          });
        });
      }}
    >
      <FieldGroup>
        <form.AppField name="name">
          {(field) => <field.TextField label="Name" placeholder="Chess" />}
        </form.AppField>
        <form.AppField name="description">
          {(field) => (
            <field.TextareaField
              label="Description"
              maxGraphemes={4000}
              placeholder={descriptionPlaceholder}
            />
          )}
        </form.AppField>
        <Field className="grid grid-flow-col" orientation="horizontal">
          <ButtonsContainer>
            <form.Subscribe
              selector={(state) => ({ isDirty: state.isDirty, isSubmitting: state.isSubmitting })}
            >
              {(state) => {
                let isDisabled = true;
                let label = "Save changes";

                if (state.isDirty) {
                  isDisabled = state.isSubmitting;
                }

                if (state.isSubmitting) {
                  label = "Saving...";
                }

                return (
                  <Button disabled={isDisabled} type="submit">
                    {label}
                  </Button>
                );
              }}
            </form.Subscribe>
          </ButtonsContainer>
        </Field>
      </FieldGroup>
    </form>
  );
};

export { EditFormOfPrototype };
