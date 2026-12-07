import { IconPencil } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";

import type { VariantInPrototypeList } from "@/shared/api/generated/variants/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import {
  BadgesOfVariantOptionSelections,
  BadgesOfVariantOptions,
  BadgesOfVariantOrigins,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/badges-of-variant";
import { SectionOfSimulationsForVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-details/section-of-simulations-for-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Page } from "@/shared/components/layout/page";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { Section } from "@/shared/components/layout/section";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

interface PropsOfPageForVariantDetails {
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
  const retryConfiguration = async (): Promise<void> => {
    await queryOfConfiguration.refetch({ throwOnError: true });
  };
  const detailsOfMetadata = [
    variant.metadataOfGame.name,
    variant.metadataOfGame.countOfPlayers === null
      ? null
      : `${variant.metadataOfGame.countOfPlayers} players`,
    variant.metadataOfGame.countOfBoardSites === null
      ? null
      : `${variant.metadataOfGame.countOfBoardSites} board sites`,
  ]
    .filter((detail): detail is string => detail !== null)
    .join(" · ");
  const labelOfMetadata = detailsOfMetadata.length > EMPTY ? detailsOfMetadata : "Not available";
  const selectedOptionItems = (() => {
    if (stateOfConfiguration.kind === "data") {
      return (
        <BadgesOfVariantOptionSelections
          categories={stateOfConfiguration.data.categoriesOfOptions}
          variant={variant}
        />
      );
    }

    if (variant.optionsInEffect.length > EMPTY) {
      return <BadgesOfVariantOptions options={variant.optionsInEffect} />;
    }

    return <span className="text-muted-foreground">Default options</span>;
  })();

  return (
    <Section title="Compiled configuration">
      <ListOfDescriptionEntries>
        <EntryOfDescriptionList term="Origins">
          {variant.origins.length > EMPTY ? (
            <BadgesOfVariantOrigins origins={variant.origins} />
          ) : (
            <span className="text-muted-foreground">No matching Origin</span>
          )}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Selected Option Items">
          {selectedOptionItems}
          {stateOfConfiguration.kind === "loading" ? (
            <Skeleton aria-label="Loading Option Category labels" className="mt-2 h-6 w-40" />
          ) : null}
          {stateOfConfiguration.kind === "error" ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Option Category labels are unavailable; compiled option descriptions are shown
              instead.
            </p>
          ) : null}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Game metadata">{labelOfMetadata}</EntryOfDescriptionList>
        <EntryOfDescriptionList term="Fingerprint">
          <code className="block max-w-full overflow-x-auto text-xs whitespace-nowrap text-muted-foreground">
            {variant.fingerprint}
          </code>
        </EntryOfDescriptionList>
      </ListOfDescriptionEntries>
      {stateOfConfiguration.kind === "error" ? (
        <StateOfDataLoadingError
          description="The read-only Option Category reference could not be loaded. Variant details and simulation navigation remain available."
          error={stateOfConfiguration.error}
          onRetry={retryConfiguration}
          title="Prototype configuration unavailable"
        />
      ) : null}
      {stateOfConfiguration.kind === "data" &&
      typeof stateOfConfiguration.refreshError !== "undefined" ? (
        <DataRefreshWarning
          error={stateOfConfiguration.refreshError}
          headingLevel="h3"
          onRetry={retryConfiguration}
        />
      ) : null}
    </Section>
  );
};

const PageForVariantDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  onRetryContext,
  refreshErrorOfContext,
  variant,
}: PropsOfPageForVariantDetails) => {
  const labelOfVariantForPage = labelOfVariant(variant);

  return (
    <Page
      actions={
        <Button
          nativeButton={false}
          render={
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
          size="sm"
          variant="outline"
        >
          <IconPencil aria-hidden="true" />
          Edit
        </Button>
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
      <SectionOfResourceDetails notes={variant.notes} />
      <SectionOfVariantConfiguration idOfPrototype={idOfPrototype} variant={variant} />
      <SectionOfSimulationsForVariant
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        idOfVariant={variant.id}
      />
    </Page>
  );
};

const RouteViewForVariantDetails = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { project, prototype, refreshErrorOfContext, retryContext, variant } =
    useVariantRouteContext({
      idOfProject,
      idOfPrototype,
      idOfVariant,
    });

  if (typeof variant === "undefined") {
    return (
      <PageWithCenteredContent>
        <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </PageWithCenteredContent>
    );
  }

  return (
    <PageForVariantDetails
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
  component: RouteViewForVariantDetails,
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
