import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";

import type {
  ResponseOfSimulationDetails,
  ResponseOfSimulationUpdate,
} from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { useUpdateAnnotationsMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import {
  FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type FieldOfFormOfSimulationAnnotations,
  SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type ValuesOfFormOfSimulationAnnotations,
  getValuesOfFormOfSimulationAnnotations,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation-annotations";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { StateOfMissingSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-shared/state-of-missing-simulation";
import { Route as RouteOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { Page } from "@/shared/components/layout/page";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

interface PropsOfFormOfSimulationAnnotations {
  defaultValues: ValuesOfFormOfSimulationAnnotations;
  onCancel: () => Promise<unknown>;
  onSuccess: (simulation: ResponseOfSimulationUpdate) => Promise<unknown>;
  submit: (values: ValuesOfFormOfSimulationAnnotations) => Promise<ResponseOfSimulationUpdate>;
}

const FormOfSimulationAnnotations = ({
  defaultValues,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfSimulationAnnotations) => {
  const form = useFormForEntity<
    ValuesOfFormOfSimulationAnnotations,
    ResponseOfSimulationUpdate,
    FieldOfFormOfSimulationAnnotations
  >({
    allowedFields: FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
    defaultValues,
    getNameOfRecord: (updatedSimulation) => updatedSimulation.name,
    mode: "edit",
    namesOfEntity: DEFINITION_OF_SIMULATION.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  });

  return (
    <form.AppForm>
      <form.FormForEntity
        mode="edit"
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
      >
        <FieldSetOfForm title="Definitions">
          <form.AppField name="name">
            {(field) => (
              <field.FieldForText
                label="Simulation name"
                maxGraphemes={RULES_OF_SIMULATION.name.maxGraphemes}
                required
              />
            )}
          </form.AppField>
          <form.AppField name="notes">
            {(field) => (
              <field.FieldForTextarea
                label="Notes"
                maxGraphemes={RULES_OF_SIMULATION.notes.maxGraphemes}
                placeholder="Add context about this simulation…"
              />
            )}
          </form.AppField>
        </FieldSetOfForm>
      </form.FormForEntity>
    </form.AppForm>
  );
};

interface PropsOfPageForSimulationEditing {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  onRetryPageData: () => Promise<void>;
  refreshErrorOfPageData: Error | null;
  simulation: ResponseOfSimulationDetails;
}

const PageForSimulationEditing = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  onRetryPageData,
  refreshErrorOfPageData,
  simulation,
}: PropsOfPageForSimulationEditing) => {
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
    >
      {refreshErrorOfPageData === null ? null : (
        <DataRefreshWarning
          description="The latest simulation or related project information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfPageData}
          headingLevel="h2"
          onRetry={onRetryPageData}
        />
      )}
      <FormOfSimulationAnnotations
        defaultValues={getValuesOfFormOfSimulationAnnotations(simulation)}
        key={simulation.id}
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
    <PageWithCenteredContent>
      <StateOfMissingSimulation
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        idOfVariant={idOfVariant}
      />
    </PageWithCenteredContent>
  );
};

const RouteViewForSimulationEditing = () => {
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
    <PageForSimulationEditing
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

const ErrorStateForSimulationEditingRoute = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype, idOfSimulation, idOfVariant } = RouteOfSimulation.useParams();

  return (
    <ErrorComponentOfEntity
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
  component: RouteViewForSimulationEditing,
  errorComponent: ErrorStateForSimulationEditingRoute,
  loader: loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_SIMULATION_EDIT),
  notFoundComponent: StateOfMissingSimulationRoute,
});

export { Route };
