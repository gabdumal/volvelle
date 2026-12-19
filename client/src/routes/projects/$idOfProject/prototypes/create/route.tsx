import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import type { ResponseOfPrototypeCreation } from "@/shared/api/generated/prototypes/commands";

import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { useCreateMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  type ValuesOfFormOfPrototype,
} from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { FormOfPrototype } from "@/routes/projects/$idOfProject/prototypes/-shared/form-of-prototype";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { createAncestorsOfPrototype } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfPageToCreatePrototype {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
}

const PageToCreatePrototype = ({ ancestors, idOfProject }: PropsOfPageToCreatePrototype) => {
  const mutation = useCreateMutationOfPrototype();
  const navigate = useNavigate();

  const submit = async (values: ValuesOfFormOfPrototype) =>
    await mutation.mutateAsync({ ...values, idOfProject, name: values.name.trim() });

  const handleSuccess = async (prototype: ResponseOfPrototypeCreation): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype: prototype.id },
      search: { tab: "overview" },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create prototype" />}
      title="Create prototype"
      width="limited"
    >
      <FormOfPrototype
        defaultValues={DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE}
        mode="create"
        onCancel={async () => {
          await navigate({
            params: { idOfProject },
            to: "/projects/$idOfProject",
          });
        }}
        onSuccess={handleSuccess}
        submit={submit}
      />
    </Page>
  );
};

const ViewToCreatePrototype = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return (
    <PageToCreatePrototype
      ancestors={createAncestorsOfPrototype(project)}
      idOfProject={idOfProject}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/create")({
  component: ViewToCreatePrototype,
});

export { Route };
