import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { SectionOfTrialResult } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/trials/$idOfTrial/-details/section-of-trial-result";
import { Route as RouteOfTrial } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/trials/$idOfTrial/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { Feedback } from "@/shared/components/feedback/feedback";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

const ViewOfTrialDetails = () => {
  const { idOfProject, idOfPrototype, idOfSimulation, idOfTrial, idOfVariant } =
    RouteOfTrial.useParams();
  const { data: simulation } = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const { data: result } = useSuspenseQuery(
    queriesOfSimulation.trialResult(idOfSimulation, idOfTrial),
  );
  const { project, prototype, variant } = useVariantRouteContext({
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

  const ancestors: AncestorOfResource[] = createAncestorsOfVariant(project, prototype, {
    id: variant.id,
    label: labelOfVariant(variant),
  });
  ancestors.push({
    id: `simulation-${simulation.id}`,
    label: simulation.name,
    render: (
      <Link
        params={{ idOfProject, idOfPrototype, idOfSimulation, idOfVariant }}
        search={(previous) => ({ ...previous, tab: "variants" })}
        to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
      />
    ),
  });

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Trial result" />}
      title="Trial result"
      width="full"
    >
      {result === null ? (
        <Feedback
          assertive={false}
          description="No complete result payload is available for this trial."
          title="Trial result unavailable"
          tone="muted"
        />
      ) : (
        <SectionOfTrialResult result={result} />
      )}
    </Page>
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/trials/$idOfTrial/",
)({
  component: ViewOfTrialDetails,
});

export { Route };
