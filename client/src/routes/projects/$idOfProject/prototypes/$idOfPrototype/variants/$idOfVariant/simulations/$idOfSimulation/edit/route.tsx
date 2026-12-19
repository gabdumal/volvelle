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
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";

interface PropsOfPageToEditSimulation {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  simulation: ResponseOfSimulationDetails;
}

const PageToEditSimulation = ({
  ancestors,
  idOfProject,
  idOfPrototype,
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
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Edit simulation" />}
      title="Edit simulation"
      width="limited"
    >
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
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });
  const { data: simulation } = queryOfSimulation;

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
      nameOfEntity={DEFINITION_OF_SIMULATION.names.singular}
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
  notFoundComponent: StateOfMissingSimulationRoute,
});

export { Route };
