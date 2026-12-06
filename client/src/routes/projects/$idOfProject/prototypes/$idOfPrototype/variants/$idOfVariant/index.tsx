import { IconPencil } from "@tabler/icons-react";
import { Link, createFileRoute } from "@tanstack/react-router";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import {
  labelOfOriginOfVariant,
  labelOfVariant,
} from "@/features/variants/model/utilities-of-variant";
import {
  BadgesOfVariantOptions,
  BadgesOfVariantOrigins,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/badges-of-variant";
import { SectionOfSimulationsForVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-details/section-of-simulations-for-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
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
import { EMPTY } from "@/shared/lib/utils";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

interface PropsOfPageForVariantDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  onRetryContext: () => Promise<void>;
  refreshErrorOfContext: Error | null;
  variant: DtoOfVariant;
}

const SectionOfVariantConfiguration = ({ variant }: { variant: DtoOfVariant }) => {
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

  return (
    <Section title="Compiled configuration">
      <ListOfDescriptionEntries>
        <EntryOfDescriptionList term="Primary origin">
          {labelOfOriginOfVariant(variant.primaryOrigin)}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="All origins">
          <BadgesOfVariantOrigins origins={variant.origins} />
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Options in effect">
          {variant.optionsInEffect.length > EMPTY ? (
            <BadgesOfVariantOptions options={variant.optionsInEffect} />
          ) : (
            <span className="text-muted-foreground">Default options</span>
          )}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Game metadata">{labelOfMetadata}</EntryOfDescriptionList>
        <EntryOfDescriptionList term="Fingerprint">
          <code className="block max-w-full overflow-x-auto text-xs whitespace-nowrap text-muted-foreground">
            {variant.fingerprint}
          </code>
        </EntryOfDescriptionList>
      </ListOfDescriptionEntries>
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
          description="The latest project, prototype, or variant catalogue information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfContext}
          headingLevel="h2"
          onRetry={onRetryContext}
        />
      )}
      <SectionOfResourceDetails notes={variant.notes} />
      <SectionOfVariantConfiguration variant={variant} />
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
      optionsOfQuery: queriesOfSimulation.listOfVariant(params.idOfVariant),
      preload,
      queryClient: context.queryClient,
    });
    return null;
  },
  loaderDeps: () => ({}),
});

export { Route };
