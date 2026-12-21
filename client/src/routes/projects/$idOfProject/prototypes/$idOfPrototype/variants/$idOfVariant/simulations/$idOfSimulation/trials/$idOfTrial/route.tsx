import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  useParams,
  useRouter,
} from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Page } from "@/shared/components/layout/page";

const ID_OF_ROUTE_FOR_TRIAL =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/trials/$idOfTrial" as const;

const ErrorStateOfTrialDetails = ({ error }: ErrorComponentProps) => {
  const router = useRouter();
  const { idOfProject, idOfPrototype, idOfSimulation, idOfVariant } = useParams({
    from: ID_OF_ROUTE_FOR_TRIAL,
  });
  const handleRetry = async (): Promise<void> => {
    await router.invalidate();
  };

  return (
    <Page contentLayout="centered">
      <StateOfDataLoadingError
        description="The complete result for this trial could not be loaded."
        error={error}
        onRetry={handleRetry}
        returnToParent={{
          nameOfParent: "simulation",
          renderLinkToParent: (
            <Link
              params={{ idOfProject, idOfPrototype, idOfSimulation, idOfVariant }}
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
            />
          ),
        }}
        title="Trial result unavailable"
      />
    </Page>
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/trials/$idOfTrial",
)({
  component: Outlet,
  errorComponent: ErrorStateOfTrialDetails,
  loader: async ({ context, params }) => {
    await context.queryClient.query(
      queriesOfSimulation.trialResult(params.idOfSimulation, params.idOfTrial),
    );
    return null;
  },
});

export { Route };
