import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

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
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

interface PropsOfPageForPrototypeCreation {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
}

const PageForPrototypeCreation = ({ ancestors, idOfProject }: PropsOfPageForPrototypeCreation) => {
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
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create prototype" />}
      title="Create prototype"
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

const ComponentForRouteToCreatePrototype = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const queryOfProject = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  throwIfQueryHasError(queryOfProject);
  const { data: project } = queryOfProject;
  return (
    <PageForPrototypeCreation
      ancestors={createAncestorsOfPrototype(project)}
      idOfProject={idOfProject}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/create")({
  component: ComponentForRouteToCreatePrototype,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/prototypes/create"),
});

export { Route };
