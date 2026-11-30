import { useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import type { ValuesOfFormOfPrototype } from "@/features/prototypes/forms/schema-of-form-of-prototype";
import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { useCreateMutationOfPrototype } from "@/features/prototypes/api/mutations-of-prototype";
import { FormOfPrototype } from "@/features/prototypes/forms/form-of-prototype";
import { BreadcrumbsOfPrototype } from "@/features/prototypes/navigation/breadcrumbs-of-prototype";

interface PropsOfPageForPrototypeCreation {
  idOfProject: string;
}

const PageForPrototypeCreation = ({ idOfProject }: PropsOfPageForPrototypeCreation) => {
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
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
      breadcrumbs={<BreadcrumbsOfPrototype current="Create prototype" project={project} />}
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
