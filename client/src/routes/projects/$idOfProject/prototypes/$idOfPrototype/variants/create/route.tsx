import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useLoaderData,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";

import type { ResponseOfVariantCreationRequirements_Serialize } from "@/shared/api/generated/variants/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { useCreateVariantMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { createDefaultValuesOfFormOfVariantCreation } from "@/features/variants/forms/schemas/schema-of-form-of-variant-creation";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { FormOfVariantCreation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/create/-components/form-of-variant-creation";
import { createAncestorsOfPrototype } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Page } from "@/shared/components/layout/page";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { EMPTY } from "@/shared/lib/utils";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { loadQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const ID_OF_ROUTE_FOR_VARIANT_CREATION =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/create" as const;

interface PropsOfPageForVariantCreation {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  onRetryContext: () => Promise<void>;
  refreshErrorOfContext: Error | null;
  requirements: ResponseOfVariantCreationRequirements_Serialize;
}

const PageForVariantCreation = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  onRetryContext,
  refreshErrorOfContext,
  requirements,
}: PropsOfPageForVariantCreation) => {
  const mutation = useCreateVariantMutationOfVariant();
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/create",
  });
  const detailsOfGame = [
    requirements.metadataOfGame.name,
    requirements.metadataOfGame.countOfPlayers === null
      ? null
      : `${requirements.metadataOfGame.countOfPlayers} players`,
    requirements.metadataOfGame.countOfBoardSites === null
      ? null
      : `${requirements.metadataOfGame.countOfBoardSites} board sites`,
  ]
    .filter((detail): detail is string => detail !== null)
    .join(" · ");

  const navigateToVariant = async (idOfVariant: string): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create Variant" />}
      subtitle={detailsOfGame.length > EMPTY ? detailsOfGame : "Game metadata unavailable"}
      title="Create Variant"
    >
      {refreshErrorOfContext === null ? null : (
        <DataRefreshWarning
          description="The latest project or Prototype information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfContext}
          headingLevel="h2"
          onRetry={onRetryContext}
        />
      )}
      <FormOfVariantCreation
        defaultValues={createDefaultValuesOfFormOfVariantCreation(requirements)}
        onCancel={async () => {
          await navigate({
            params: { idOfProject, idOfPrototype },
            search: (previous) => ({ ...previous, tab: "variants" }),
            to: "/projects/$idOfProject/prototypes/$idOfPrototype",
          });
        }}
        onOpenExistingVariant={async (variant) => {
          await navigateToVariant(variant.id);
        }}
        onSuccess={async (variant) => {
          await navigateToVariant(variant.id);
        }}
        requirements={requirements}
        submit={async (request) => await mutation.mutateAsync(request)}
      />
    </Page>
  );
};

const RouteViewForVariantCreation = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const requirements = useLoaderData({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/create",
  });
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

  if (requirements === null) {
    return null;
  }

  const { data: project } = queryOfProject;
  const { data: prototype } = queryOfPrototype;
  const retryContext = async (): Promise<void> => {
    await Promise.all([
      queryOfProject.refetch({ throwOnError: true }),
      queryOfPrototype.refetch({ throwOnError: true }),
    ]);
  };

  return (
    <PageForVariantCreation
      ancestors={createAncestorsOfPrototype(project, prototype)}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      onRetryContext={retryContext}
      refreshErrorOfContext={refreshErrorOfProject ?? refreshErrorOfPrototype}
      requirements={requirements}
    />
  );
};

const ErrorStateForVariantCreationRoute = ({ error }: ErrorComponentProps) => {
  const router = useRouter();
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();

  return (
    <PageWithCenteredContent>
      <StateOfDataLoadingError
        description="The Option Categories and Items needed to create a Variant could not be loaded. Try again or return to the Prototype."
        error={error}
        onRetry={async () => {
          await router.invalidate();
        }}
        returnToParent={{
          nameOfParent: "prototype",
          renderLinkToParent: (
            <Link
              params={{ idOfProject, idOfPrototype }}
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype"
            />
          ),
        }}
        title="Variant creation requirements unavailable"
      />
    </PageWithCenteredContent>
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/variants/create")({
  component: RouteViewForVariantCreation,
  errorComponent: ErrorStateForVariantCreationRoute,
  loader: async ({ abortController, context, params, preload }) =>
    await loadQueryWithDevelopmentState({
      abortController,
      idOfRoute: ID_OF_ROUTE_FOR_VARIANT_CREATION,
      optionsOfQuery: queriesOfVariant.creationRequirements(params.idOfPrototype),
      preload,
      queryClient: context.queryClient,
    }),
});

export { Route };
