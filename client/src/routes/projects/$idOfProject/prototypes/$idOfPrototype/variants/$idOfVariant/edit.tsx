import { type ErrorComponentProps, createFileRoute } from "@tanstack/react-router";

import { createAncestorsOfVariant } from "@/app/composition/ancestors-of-resource-hierarchy";
import { useVariantRouteContext } from "@/app/composition/use-variant-route-context";
import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { PageForVariantEditing } from "@/features/variants/pages/page-for-variant-editing";
import { NotFoundVariantState } from "@/features/variants/views/states/not-found-variant-state";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ID_OF_ROUTE_FOR_VARIANT_EDIT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit" as const;

const ComponentForNotFoundVariant = () => {
  const { idOfProject, idOfPrototype } = RouteOfVariant.useParams();
  return (
    <PageWithCenteredContent>
      <NotFoundVariantState idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
    </PageWithCenteredContent>
  );
};

const ComponentForRouteToEditVariant = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return (
      <PageWithCenteredContent>
        <NotFoundVariantState idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </PageWithCenteredContent>
    );
  }

  return (
    <PageForVariantEditing
      ancestors={createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })}
      idOfProject={idOfProject}
      variant={variant}
    />
  );
};

const ComponentForErrorOnRouteToEditVariant = ({ error }: ErrorComponentProps) => {
  const { idOfPrototype } = RouteOfVariant.useParams();

  return (
    <ErrorComponentOfEntity
      definitionOfEntity={DEFINITION_OF_VARIANT}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_VARIANT_EDIT}
      nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
      optionsOfQuery={queriesOfVariant.catalogue(idOfPrototype)}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit",
)({
  component: ComponentForRouteToEditVariant,
  errorComponent: ComponentForErrorOnRouteToEditVariant,
  loader: loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_VARIANT_EDIT),
  notFoundComponent: ComponentForNotFoundVariant,
});

export { Route };
