import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { toast } from "@/components/ui/toast";
import { useCreateProjectMutation } from "@/features/projects/api/project-mutations";
import { ProjectApiError } from "@/features/projects/api/projects";
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import {
  projectFormSchema,
  type ProjectFormValues,
} from "@/features/projects/schemas/project-form.schema";
import { capitalizeFirst } from "@/lib/capitalize";
import { graphemeCount } from "@/lib/graphemes";

const idOfProjectForm = `create-${definitionsOfProject.routeName}-form`;
const idOfNameField = `${definitionsOfProject.routeName}-${definitionsOfProject.entity.fields.name.name}`;
const idOfDescriptionField = `${definitionsOfProject.routeName}-${definitionsOfProject.entity.fields.description.name}`;

const ProjectForm = () => {
  const createProjectMutation = useCreateProjectMutation();
  const navigate = useNavigate();
  const form = useForm<ProjectFormValues>({
    defaultValues: {
      [definitionsOfProject.entity.fields.description.name]: "",
      [definitionsOfProject.entity.fields.name.name]: "",
    },
    resolver: zodResolver(projectFormSchema),
  });

  const onSubmit = async (data: ProjectFormValues) => {
    const project = await createProjectMutation
      .mutateAsync(data)
      .catch((error: unknown) => {
        if (
          error instanceof ProjectApiError &&
          (error.field === definitionsOfProject.entity.fields.name.name ||
            error.field === definitionsOfProject.entity.fields.description.name)
        ) {
          form.setError(error.field, {
            message: error.message,
            type: "server",
          });

          return null;
        }

        toast.add({
          description:
            error instanceof Error
              ? error.message
              : `An unexpected error occurred while creating the ${definitionsOfProject.entity.name.singular}. Please try again.`,
          title: `Unable to create ${definitionsOfProject.entity.name.singular}`,
          type: "error",
        });

        return null;
      });

    if (project === null) {
      return;
    }

    toast.add({
      description: `“${project.name}” has been created successfully.`,
      title: `${capitalizeFirst(definitionsOfProject.entity.name.singular)} created`,
      type: "success",
    });

    await navigate(`/${definitionsOfProject.routeName}`);
  };

  return (
    <form
      aria-busy={form.formState.isSubmitting}
      id={idOfProjectForm}
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <FieldGroup>
        <Controller
          control={form.control}
          name={definitionsOfProject.entity.fields.name.name}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={idOfNameField}>Name</FieldLabel>
                <FieldDescription>
                  Choose a unique name for your{" "}
                  {definitionsOfProject.entity.name.singular}.
                </FieldDescription>
              </FieldContent>
              <Input
                {...field}
                aria-invalid={fieldState.invalid}
                autoComplete="off"
                id={idOfNameField}
                onChange={(event) => {
                  field.onChange(event);
                  if (fieldState.error?.type === "server") {
                    form.clearErrors(
                      definitionsOfProject.entity.fields.name.name,
                    );
                  }
                }}
                placeholder="Chess"
                type="text"
              />
              {fieldState.invalid ? (
                <FieldError errors={[fieldState.error]} />
              ) : null}
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name={definitionsOfProject.entity.fields.description.name}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={idOfDescriptionField}>
                  Description
                </FieldLabel>
                <FieldDescription>
                  Describe your {definitionsOfProject.entity.name.singular}.
                </FieldDescription>
              </FieldContent>
              <InputGroup>
                <InputGroupTextarea
                  {...field}
                  aria-invalid={fieldState.invalid}
                  id={idOfDescriptionField}
                  onChange={(event) => {
                    field.onChange(event);
                    if (fieldState.error?.type === "server") {
                      form.clearErrors(
                        definitionsOfProject.entity.fields.description.name,
                      );
                    }
                  }}
                  placeholder="Tabletop game for 2 players, on a square board of 8x8 slots. Each player has a specific set of pieces."
                  rows={4}
                />
                <InputGroupAddon align="block-end">
                  <InputGroupText className="tabular-nums">
                    {graphemeCount(field.value)}/
                    {
                      definitionsOfProject.entity.fields.description
                        .maxGraphemes
                    }{" "}
                    characters
                  </InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              {fieldState.invalid ? (
                <FieldError errors={[fieldState.error]} />
              ) : null}
            </Field>
          )}
        />
        <Field className="grid grid-flow-col" orientation="horizontal">
          <Button
            disabled={form.formState.isSubmitting}
            onClick={() => {
              form.reset();
            }}
            type="button"
            variant="outline"
          >
            Reset
          </Button>
          <Button
            disabled={form.formState.isSubmitting}
            form={idOfProjectForm}
            type="submit"
          >
            {form.formState.isSubmitting
              ? "Creating..."
              : `Create ${definitionsOfProject.entity.name.singular}`}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
};

export { ProjectForm };
