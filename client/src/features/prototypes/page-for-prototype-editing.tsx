import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type {
  DtoOfPrototype,
  DtoOfSummaryOfPrototype,
} from "@/shared/api/generated/prototypes/commands";

import { useUpdateMutationOfPrototype } from "@/features/prototypes/api/mutations-of-prototype";
import { FormOfPrototype } from "@/features/prototypes/forms/form-of-prototype";
import { getValuesOfFormOfPrototype } from "@/features/prototypes/forms/schema-of-form-of-prototype";
import { BreadcrumbsOfPrototype } from "@/features/prototypes/navigation/breadcrumbs-of-prototype";

interface PropsOfPageForPrototypeEditing {
  project: DtoOfProject;
  prototype: DtoOfPrototype;
}

const PageForPrototypeEditing = ({ project, prototype }: PropsOfPageForPrototypeEditing) => {
  const mutation = useUpdateMutationOfPrototype();
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype/edit" });

  const submit = async (values: ReturnType<typeof getValuesOfFormOfPrototype>) =>
    await mutation.mutateAsync({
      idOfProject: project.id,
      idOfPrototype: prototype.id,
      name: values.name.trim(),
      nameOfSourceFile: values.nameOfSourceFile,
      notes: values.notes,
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
      onCancel={async () => {
        await navigate({
          params: { idOfProject: project.id, idOfPrototype: prototype.id },
          search: (previous) => previous,
          to: "/projects/$idOfProject/prototypes/$idOfPrototype",
        });
      }}
      onSuccess={handleSuccess}
      submit={submit}
    />
  );
};

export { PageForPrototypeEditing };
export type { PropsOfPageForPrototypeEditing };
