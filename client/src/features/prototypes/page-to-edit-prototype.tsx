import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type {
  DtoOfPrototype,
  DtoOfSummaryOfPrototype,
} from "@/shared/api/generated/prototypes/commands";

import { useUpdateMutationOfPrototype } from "@/features/prototypes/api/prototype.mutations";
import { FormOfPrototype } from "@/features/prototypes/forms/form-of-prototype";
import { getValuesOfFormOfPrototype } from "@/features/prototypes/forms/form-of-prototype.schema";
import { BreadcrumbsOfPrototype } from "@/features/prototypes/navigation/breadcrumbs-of-prototype";

interface PropsOfPageToEditPrototype {
  project: DtoOfProject;
  prototype: DtoOfPrototype;
}

const PageToEditPrototype = ({ project, prototype }: PropsOfPageToEditPrototype) => {
  const mutation = useUpdateMutationOfPrototype();
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype/edit" });

  const submit = async (values: ReturnType<typeof getValuesOfFormOfPrototype>) =>
    await mutation.mutateAsync({
      idOfProject: project.id,
      idOfPrototype: prototype.id,
      name: values.name.trim(),
      notes: values.notes,
      sourceFileName: values.sourceFileName,
    });

  const handleSuccess = async (updatedPrototype: DtoOfSummaryOfPrototype): Promise<void> => {
    await navigate({
      params: {
        idOfProject: updatedPrototype.idOfProject,
        idOfPrototype: updatedPrototype.id,
      },
      search: (previous) => previous,
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <FormOfPrototype
      breadcrumbs={
        <BreadcrumbsOfPrototype current="Edit prototype" project={project} prototype={prototype} />
      }
      defaultValues={getValuesOfFormOfPrototype(prototype)}
      key={prototype.id}
      mode="edit"
      onSuccess={handleSuccess}
      submit={submit}
    />
  );
};

export { PageToEditPrototype };
export type { PropsOfPageToEditPrototype };
