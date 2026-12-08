import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import type { ResponseOfPrototypeCreation } from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { useCreateMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  type ValuesOfFormOfPrototype,
} from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { FormOfPrototype } from "@/routes/projects/$idOfProject/prototypes/-shared/form-of-prototype";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { createAncestorsOfPrototype } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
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
  onRetryProject: () => Promise<void>;
  refreshErrorOfProject: Error | null;
}

const PageForPrototypeCreation = ({
  ancestors,
  idOfProject,
  onRetryProject,
  refreshErrorOfProject,
}: PropsOfPageForPrototypeCreation) => {
  const mutation = useCreateMutationOfPrototype();
  const navigate = useNavigate();

  const submit = async (values: ValuesOfFormOfPrototype) =>
    await mutation.mutateAsync({ ...values, idOfProject, name: values.name.trim() });

  const handleSuccess = async (prototype: ResponseOfPrototypeCreation): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype: prototype.id },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create prototype" />}
      title="Create prototype"
      width="limited"
    >
      {refreshErrorOfProject === null ? null : (
        <DataRefreshWarning
          description="The latest project information could not be loaded. The previously loaded project details remain available and may be out of date."
          error={refreshErrorOfProject}
          headingLevel="h2"
          onRetry={onRetryProject}
        />
      )}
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

const RouteViewForPrototypeCreation = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const queryOfProject = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const refreshErrorOfProject = throwIfQueryHasError(
    queryOfProject,
    DEFINITION_OF_PROJECT.isNotFoundError,
  );
  const { data: project } = queryOfProject;
  const retryProject = async (): Promise<void> => {
    await queryOfProject.refetch({ throwOnError: true });
  };

  return (
    <PageForPrototypeCreation
      ancestors={createAncestorsOfPrototype(project)}
      idOfProject={idOfProject}
      onRetryProject={retryProject}
      refreshErrorOfProject={refreshErrorOfProject}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/create")({
  component: RouteViewForPrototypeCreation,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/prototypes/create"),
});

export { Route };
