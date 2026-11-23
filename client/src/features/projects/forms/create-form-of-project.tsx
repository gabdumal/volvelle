import { useRouteRegistry } from "@app/router/route-registry-context";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { ApiErrorOfProject } from "@features/projects/api/project.api";
import { useCreateMutationOfProject } from "@features/projects/api/project.mutations";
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
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => {
                let label = "Create";

                if (isSubmitting) {
                  label = "Creating...";
                }

                return (
                  <Button disabled={isSubmitting} type="submit">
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

export { CreateFormOfProject };
