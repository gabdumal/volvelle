import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";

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
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { definitionsOfProjectDomain } from "@/features/projects/lib/domain-definitions";
import {
  projectFormSchema,
  type ProjectFormValues,
} from "@/features/projects/schemas/project-form.schema";
import { graphemeCount } from "@/lib/graphemes";

const idOfProjectForm = `create-${definitionsOfProject.entityNameInSingular}-form`;
const idOfNameField = `${definitionsOfProject.entityNameInSingular}-name`;
const idOfDescriptionField = `${definitionsOfProject.entityNameInSingular}-description`;

const ProjectForm = () => {
  const form = useForm<ProjectFormValues>({
    defaultValues: {
      description: "",
      name: "",
    },
    resolver: zodResolver(projectFormSchema),
  });

  const onSubmit = (data: ProjectFormValues) => {
    toast.add({
      description: (
        <pre className="bg-code text-code-foreground mt-2 w-[320px] overflow-x-auto rounded-md p-4">
          <code>{JSON.stringify(data, null, 2)}</code>
        </pre>
      ),
      title: "You submitted the following values:",
    });
  };

  return (
    <form
      className="pt-4"
      id={idOfProjectForm}
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <FieldGroup>
        <Controller
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={idOfNameField}>Name</FieldLabel>
                <FieldDescription>
                  Choose a unique name for your{" "}
                  {definitionsOfProject.entityNameInSingular}.
                </FieldDescription>
              </FieldContent>
              <Input
                {...field}
                aria-invalid={fieldState.invalid}
                autoComplete="off"
                id={idOfNameField}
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
          name="description"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={idOfDescriptionField}>
                  Description
                </FieldLabel>
                <FieldDescription>
                  Describe your {definitionsOfProject.entityNameInSingular}.
                </FieldDescription>
              </FieldContent>
              <InputGroup>
                <InputGroupTextarea
                  {...field}
                  aria-invalid={fieldState.invalid}
                  id={idOfDescriptionField}
                  placeholder="Tabletop game for 2 players, on a square board of 8x8 slots. Each player has a specific set of pieces."
                  rows={4}
                />
                <InputGroupAddon align="block-end">
                  <InputGroupText className="tabular-nums">
                    {graphemeCount(field.value)}/
                    {definitionsOfProjectDomain.description.maxGraphemes}{" "}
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
            onClick={() => {
              form.reset();
            }}
            type="button"
            variant="outline"
          >
            Reset
          </Button>
          <Button form={idOfProjectForm} type="submit">
            Submit
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
};

export { ProjectForm };
