import { useNavigate } from "@tanstack/react-router";

import type {
  DtoOfPrototype,
  DtoOfSummaryOfPrototype,
} from "@/shared/api/generated/prototypes/commands";

import { useUpdateMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import { FormOfPrototype } from "@/features/prototypes/forms/form-of-prototype";
import { getValuesOfFormOfPrototype } from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfPageForPrototypeEditing {
  ancestors: readonly AncestorOfResource[];
  prototype: DtoOfPrototype;
}

const PageForPrototypeEditing = ({ ancestors, prototype }: PropsOfPageForPrototypeEditing) => {
  const mutation = useUpdateMutationOfPrototype();
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype/edit" });

  const submit = async (values: ReturnType<typeof getValuesOfFormOfPrototype>) =>
    await mutation.mutateAsync({
      idOfProject: prototype.idOfProject,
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
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Edit prototype" />}
      title="Edit prototype"
    >
      <FormOfPrototype
        defaultValues={getValuesOfFormOfPrototype(prototype)}
        key={prototype.id}
        mode="edit"
        onCancel={async () => {
          await navigate({
            params: { idOfProject: prototype.idOfProject, idOfPrototype: prototype.id },
            search: (previous) => previous,
            to: "/projects/$idOfProject/prototypes/$idOfPrototype",
          });
        }}
        onSuccess={handleSuccess}
        submit={submit}
      />
    </Page>
  );
};

export { PageForPrototypeEditing };
export type { PropsOfPageForPrototypeEditing };
