import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { useUpdateAnnotationsMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import {
  type ValuesOfFormOfSimulationAnnotations,
  getValuesOfFormOfSimulationAnnotations,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { StateOfMissingSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-shared/state-of-missing-simulation";
import { Route as RouteOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route";
import { FormOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/-shared/form-of-simulation";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

interface PropsOfPageToEditSimulation {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  onRetryPageData: () => Promise<void>;
  refreshErrorOfPageData: Error | null;
  simulation: ResponseOfSimulationDetails;
}

const PageToEditSimulation = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  onRetryPageData,
  refreshErrorOfPageData,
  simulation,
}: PropsOfPageToEditSimulation) => {
  const mutation = useUpdateAnnotationsMutationOfSimulation();
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit",
  });

  const submit = async (values: ValuesOfFormOfSimulationAnnotations) =>
    await mutation.mutateAsync({
      id: simulation.id,
      name: values.name.trim(),
      notes: values.notes,
    });

  const navigateToSimulationDetails = async (): Promise<void> => {
    await navigate({
      params: {
        idOfProject,
        idOfPrototype,
        idOfSimulation: simulation.id,
        idOfVariant: simulation.idOfVariant,
      },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Edit simulation" />}
      title="Edit simulation"
      width="limited"
    >
      {refreshErrorOfPageData === null ? null : (
        <DataRefreshWarning
          description="The latest simulation or related project information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfPageData}
          headingLevel="h2"
          onRetry={onRetryPageData}
        />
      )}
      <FormOfSimulation
        defaultValues={getValuesOfFormOfSimulationAnnotations(simulation)}
        key={simulation.id}
        mode="edit"
        onCancel={navigateToSimulationDetails}
        onSuccess={navigateToSimulationDetails}
        submit={submit}
      />
    </Page>
  );
};

const ID_OF_ROUTE_FOR_SIMULATION_EDIT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit" as const;

const StateOfMissingSimulationRoute = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfSimulation.useParams();

  return (
    <Page contentLayout="centered">
      <StateOfMissingSimulation
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        idOfVariant={idOfVariant}
      />
    </Page>
  );
};

const ViewToEditSimulation = () => {
  const { idOfProject, idOfPrototype, idOfSimulation, idOfVariant } = RouteOfSimulation.useParams();
  const queryOfSimulation = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const { project, prototype, refreshErrorOfContext, retryContext, variant } =
    useVariantRouteContext({
      idOfProject,
      idOfPrototype,
      idOfVariant,
    });
  const refreshErrorOfSimulation = throwIfQueryHasError(
    queryOfSimulation,
    DEFINITION_OF_SIMULATION.isNotFoundError,
  );
  const refreshErrorOfPageData = refreshErrorOfSimulation ?? refreshErrorOfContext;
  const { data: simulation } = queryOfSimulation;
  const retryPageData = async (): Promise<void> => {
    await Promise.all([queryOfSimulation.refetch({ throwOnError: true }), retryContext()]);
  };

  if (typeof variant === "undefined" || simulation.idOfVariant !== idOfVariant) {
    return <StateOfMissingSimulationRoute />;
  }

  return (
    <PageToEditSimulation
      ancestors={createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      onRetryPageData={retryPageData}
      refreshErrorOfPageData={refreshErrorOfPageData}
      simulation={simulation}
    />
  );
};

const ErrorStateForRouteToEditSimulation = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype, idOfSimulation, idOfVariant } = RouteOfSimulation.useParams();

  return (
    <PageForEntityLoadError
      definitionOfEntity={DEFINITION_OF_SIMULATION}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_SIMULATION_EDIT}
      nameOfEntity={DEFINITION_OF_SIMULATION.names.singular}
      optionsOfQuery={queriesOfSimulation.detail(idOfSimulation)}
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
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit",
)({
  component: ViewToEditSimulation,
  errorComponent: ErrorStateForRouteToEditSimulation,
  loader: loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_SIMULATION_EDIT),
  notFoundComponent: StateOfMissingSimulationRoute,
});

export { Route };
