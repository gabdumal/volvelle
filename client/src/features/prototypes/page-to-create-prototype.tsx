import { useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import type { ValuesOfFormOfPrototype } from "@/features/prototypes/forms/form-of-prototype.schema";
import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { useCreateMutationOfPrototype } from "@/features/prototypes/api/prototype.mutations";
import { FormOfPrototype } from "@/features/prototypes/forms/form-of-prototype";
import { BreadcrumbsOfPrototype } from "@/features/prototypes/navigation/breadcrumbs-of-prototype";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";

const PageToCreatePrototype = () => {
  const { idOfProject } = ProjectRoute.useParams();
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
      onSuccess={handleSuccess}
      submit={submit}
    />
  );
};

export { PageToCreatePrototype };
