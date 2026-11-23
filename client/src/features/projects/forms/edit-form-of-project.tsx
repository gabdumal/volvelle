import type { Project } from "@entities/entity-types";

import { useRouteRegistry } from "@app/router/route-registry-context";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { ApiErrorOfProject } from "@features/projects/api/project.api";
import { useUpdateMutationOfProject } from "@features/projects/api/project.mutations";
import { SCHEMA_OF_PROJECT_FORM } from "@features/projects/forms/project-form.schema";
import { FIELD_OF_PROJECT } from "@shared/api/generated";
import { ButtonsContainer } from "@shared/components/layout/buttons-container";
import { Button } from "@shared/components/ui/button";
import { Field, FieldGroup } from "@shared/components/ui/field";
import { toast } from "@shared/components/ui/toast";
import { useAppForm } from "@shared/forms/create-app-form";
import { getMessageOfError } from "@shared/lib/errors";
import { capitalizeFirst } from "@shared/lib/strings";
import { useNavigate } from "@tanstack/react-router";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

type FieldOfProjectForm = typeof FIELD_OF_PROJECT.NAME | typeof FIELD_OF_PROJECT.DESCRIPTION;

const editableFieldsOfForm: ReadonlySet<string> = new Set<FieldOfProjectForm>([
  FIELD_OF_PROJECT.NAME,
  FIELD_OF_PROJECT.DESCRIPTION,
]);

const isFieldOfProjectForm = (field: string): field is FieldOfProjectForm =>
  editableFieldsOfForm.has(field);

const descriptionPlaceholder =
  "Tabletop game for 2 players, on a square board of 8x8 slots. " +
  "Each player has a specific set of pieces.";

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
          if (typeof error.field === "string") {
            if (isFieldOfProjectForm(error.field)) {
              form.setFieldMeta(error.field, (previous) => ({
                ...previous,
                errorMap: { ...previous.errorMap, onServer: error.message },
              }));
              return;
            }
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

export { EditFormOfProject };
