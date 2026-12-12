import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import type { VariantInPrototypeList } from "@/shared/api/generated/variants/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { useDeleteMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import {
  BadgesOfVariantOptionSelections,
  BadgesOfVariantOrigins,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/badges-of-variant";
import { SectionOfSimulationsForVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-details/section-of-simulations-for-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ActionsOfDetailsOfResource } from "@/shared/components/resources/actions-of-details-of-resource";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { SectionOfDetailsOfResource } from "@/shared/components/resources/section-of-details-of-resource";
import { Alert } from "@/shared/components/ui/alert";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

interface PropsOfPageToViewVariantDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  onRetryContext: () => Promise<void>;
  refreshErrorOfContext: Error | null;
  variant: VariantInPrototypeList;
}

const SectionOfVariantConfiguration = ({
  idOfPrototype,
  variant,
}: {
  idOfPrototype: string;
  variant: VariantInPrototypeList;
}) => {
  const queryOfConfiguration = useQuery({
    ...queriesOfVariant.prototypeConfiguration(idOfPrototype),
    retry: false,
  });
  const stateOfConfiguration = stateOfQuery(queryOfConfiguration);
  const configurationView = (() => {
    switch (stateOfConfiguration.kind) {
      case "data":
        return {
          error: null,
          options: (
            <BadgesOfVariantOptionSelections
              options={stateOfConfiguration.data.options}
              variant={variant}
            />
          ),
          refreshError: stateOfConfiguration.refreshError ?? null,
        };

      case "error":
        return {
          error: stateOfConfiguration.error,
          options: <p className="text-destructive">Options are unavailable.</p>,
          refreshError: null,
        };

      case "loading":
        return {
          error: null,
          options: (
            <StateOfPendingContent label="Loading options…">
              <Skeleton className="h-[23.98px] w-40" />
            </StateOfPendingContent>
          ),
          refreshError: null,
        };

      case "idle":
        return {
          error: null,
          options: (
            <Alert className="text-muted-foreground" role="note">
              Prototype configuration was not loaded for this view.
            </Alert>
          ),
          refreshError: null,
        };

      default: {
        const unhandledState: never = stateOfConfiguration;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();
  const retryConfiguration = async (): Promise<void> => {
    await queryOfConfiguration.refetch({ throwOnError: true });
  };

  return (
    <Section title="Configuration">
      {configurationView.error === null ? null : (
        <StateOfDataLoadingError
          description="The options reference could not be loaded. Variant details and simulation navigation remain available."
          error={configurationView.error}
          onRetry={retryConfiguration}
          title="Prototype configuration unavailable"
        />
      )}

      {configurationView.refreshError === null ? null : (
        <DataRefreshWarning
          error={configurationView.refreshError}
          headingLevel="h3"
          onRetry={retryConfiguration}
        />
      )}

      <ListOfDescriptionEntries>
        <EntryOfDescriptionList term="Options">{configurationView.options}</EntryOfDescriptionList>

        <EntryOfDescriptionList term="Origins">
          {variant.origins.length > EMPTY ? (
            <BadgesOfVariantOrigins origins={variant.origins} />
          ) : (
            <span className="text-muted-foreground">No matching origin</span>
          )}
        </EntryOfDescriptionList>

        <EntryOfDescriptionList term="Fingerprint">
          <code className="block h-max max-w-full overflow-x-auto text-xs whitespace-nowrap text-muted-foreground">
            {variant.fingerprint}
          </code>
        </EntryOfDescriptionList>
      </ListOfDescriptionEntries>
    </Section>
  );
};

const PageToViewVariantDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  onRetryContext,
  refreshErrorOfContext,
  variant,
}: PropsOfPageToViewVariantDetails) => {
  const labelOfVariantForPage = labelOfVariant(variant);
  const deleteMutation = useDeleteMutationOfVariant();
  const navigate = useNavigate();
  const deleteRecord = async () =>
    await deleteMutation.mutateAsync({ idOfPrototype, idOfVariant: variant.id });
  const handleDeleteSuccess = async (): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <Page
      actions={
        <ActionsOfDetailsOfResource
          deleteRecord={deleteRecord}
          descriptionOfDeletion="Deleting this variant also permanently deletes its simulations and trial history. Any unfinished simulations are cancelled first. This action cannot be undone."
          editLink={
            <Link
              params={{
                idOfProject,
                idOfPrototype,
                idOfVariant: variant.id,
              }}
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit"
            />
          }
          isDeleting={deleteMutation.isPending}
          nameOfRecord={labelOfVariantForPage}
          namesOfEntity={DEFINITION_OF_VARIANT.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={labelOfVariantForPage} />}
      title={labelOfVariantForPage}
      width="full"
    >
      {refreshErrorOfContext === null ? null : (
        <DataRefreshWarning
          description="The latest project, prototype, or variant information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfContext}
          headingLevel="h2"
          onRetry={onRetryContext}
        />
      )}

      <SectionOfDetailsOfResource notes={variant.notes} />

      <SectionOfVariantConfiguration idOfPrototype={idOfPrototype} variant={variant} />

      <SectionOfSimulationsForVariant
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        idOfVariant={variant.id}
      />
    </Page>
  );
};

const ViewOfVariantDetails = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { project, prototype, refreshErrorOfContext, retryContext, variant } =
    useVariantRouteContext({
      idOfProject,
      idOfPrototype,
      idOfVariant,
    });

  if (typeof variant === "undefined") {
    return (
      <Page contentLayout="centered">
        <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </Page>
    );
  }

  return (
    <PageToViewVariantDetails
      ancestors={createAncestorsOfVariant(project, prototype)}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      onRetryContext={retryContext}
      refreshErrorOfContext={refreshErrorOfContext}
      variant={variant}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/",
)({
  component: ViewOfVariantDetails,
  loader: async ({ abortController, context, params, preload }) => {
    await startQueryWithDevelopmentState({
      abortController,
      idOfRoute: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
      optionsOfQuery: queriesOfSimulation.list(params.idOfVariant),
      preload,
      queryClient: context.queryClient,
    });
    return null;
  },
  loaderDeps: () => ({}),
});

export { Route };
