import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { useCreateMutationOfPrototype } from "@/features/prototypes/api/prototype.mutations";
import { FormOfPrototype } from "@/features/prototypes/forms/form-of-prototype";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";
import { ResourceBreadcrumbs } from "@/shared/components/resources/resource-breadcrumbs";

const PageToCreatePrototype = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const mutation = useCreateMutationOfPrototype();
  const navigate = useNavigate();

  const submit = async (values: { content: string; name: string; notes: string }) =>
    await mutation.mutateAsync({ ...values, idOfProject, name: values.name.trim() });

  const handleSuccess = async (prototype: DtoOfSummaryOfPrototype): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype: prototype.id },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <FormOfPrototype
      breadcrumbs={
        <ResourceBreadcrumbs
          ancestors={[
            { id: "projects", label: "Projects", render: <Link to="/projects" /> },
            {
              id: `project-${project.id}`,
              label: project.name,
              render: <Link params={{ idOfProject }} to="/projects/$idOfProject" />,
            },
          ]}
          current="Create prototype"
        />
      }
      onSuccess={handleSuccess}
      submit={submit}
    />
  );
};

export { PageToCreatePrototype };
