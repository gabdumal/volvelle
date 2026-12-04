import type { ReactNode } from "react";

import { useNavigate } from "@tanstack/react-router";

import type { ValuesOfFormOfPrototype } from "@/features/prototypes/forms/schema-of-form-of-prototype";
import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { useCreateMutationOfPrototype } from "@/features/prototypes/api/mutations-of-prototype";
import { FormOfPrototype } from "@/features/prototypes/forms/form-of-prototype";

interface PropsOfPageForPrototypeCreation {
  breadcrumbs: ReactNode;
  idOfProject: string;
}

const PageForPrototypeCreation = ({
  breadcrumbs,
  idOfProject,
}: PropsOfPageForPrototypeCreation) => {
  const mutation = useCreateMutationOfPrototype();
  const navigate = useNavigate();

  const submit = async (values: ValuesOfFormOfPrototype) =>
    await mutation.mutateAsync({ ...values, idOfProject, name: values.name.trim() });

  const handleSuccess = async (prototype: DtoOfSummaryOfPrototype): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype: prototype.id },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <FormOfPrototype
      breadcrumbs={breadcrumbs}
      onCancel={async () => {
        await navigate({
          params: { idOfProject },
          to: "/projects/$idOfProject",
        });
      }}
      onSuccess={handleSuccess}
      submit={submit}
    />
  );
};

export { PageForPrototypeCreation };
export type { PropsOfPageForPrototypeCreation };
