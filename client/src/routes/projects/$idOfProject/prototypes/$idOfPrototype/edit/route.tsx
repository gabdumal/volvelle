import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";

import type {
  PrototypeInProjectList,
  ResponseOfPrototypeDetails,
} from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { useUpdateMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { getValuesOfFormOfPrototype } from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { FormOfPrototype } from "@/routes/projects/$idOfProject/prototypes/-shared/form-of-prototype";
import { createAncestorsOfPrototype } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

interface PropsOfPageForPrototypeEditing {
  ancestors: readonly AncestorOfResource[];
  onRetryResources: () => Promise<void>;
  prototype: ResponseOfPrototypeDetails;
  refreshErrorOfResources: Error | null;
}

const PageForPrototypeEditing = ({
  ancestors,
  onRetryResources,
  prototype,
  refreshErrorOfResources,
}: PropsOfPageForPrototypeEditing) => {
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

  const handleSuccess = async (updatedPrototype: PrototypeInProjectList): Promise<void> => {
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
      width="limited"
    >
      {refreshErrorOfResources === null ? null : (
        <DataRefreshWarning
          description="The latest project or prototype information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfResources}
          headingLevel="h2"
          onRetry={onRetryResources}
        />
      )}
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

const RouteViewForPrototypeEditing = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const queryOfProject = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const queryOfPrototype = useSuspenseQuery(queriesOfPrototype.detail(idOfProject, idOfPrototype));
  const refreshErrorOfProject = throwIfQueryHasError(
    queryOfProject,
    DEFINITION_OF_PROJECT.isNotFoundError,
  );
  const refreshErrorOfPrototype = throwIfQueryHasError(
    queryOfPrototype,
    DEFINITION_OF_PROTOTYPE.isNotFoundError,
  );
  const refreshErrorOfResources = refreshErrorOfProject ?? refreshErrorOfPrototype;
  const { data: project } = queryOfProject;
  const { data: prototype } = queryOfPrototype;
  const retryResources = async (): Promise<void> => {
    await Promise.all([
      queryOfProject.refetch({ throwOnError: true }),
      queryOfPrototype.refetch({ throwOnError: true }),
    ]);
  };

  return (
    <PageForPrototypeEditing
      ancestors={createAncestorsOfPrototype(project, prototype)}
      onRetryResources={retryResources}
      prototype={prototype}
      refreshErrorOfResources={refreshErrorOfResources}
    />
  );
};

const ErrorStateForPrototypeEditingRoute = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();

  return (
    <PageForEntityLoadError
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      idOfRoute="/projects/$idOfProject/prototypes/$idOfPrototype/edit"
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      optionsOfQuery={queriesOfPrototype.detail(idOfProject, idOfPrototype)}
      returnToParent={{
        nameOfParent: "prototype",
        renderLinkToParent: (
          <Link
            params={{ idOfProject, idOfPrototype }}
            search={(previous) => previous}
            to="/projects/$idOfProject/prototypes/$idOfPrototype"
          />
        ),
      }}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/edit")({
  component: RouteViewForPrototypeEditing,
  errorComponent: ErrorStateForPrototypeEditingRoute,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/prototypes/$idOfPrototype/edit"),
});

export { Route };
