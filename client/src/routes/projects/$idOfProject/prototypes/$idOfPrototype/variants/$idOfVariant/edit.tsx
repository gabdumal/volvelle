import { type ErrorComponentProps, createFileRoute } from "@tanstack/react-router";

import { useVariantRouteContext } from "@/app/composition/use-variant-route-context";
import { queriesOfVariant } from "@/features/variants/api/queries-of-variant";
import { DEFINITION_OF_VARIANT } from "@/features/variants/definition-of-variant";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { PageForNotFoundVariant } from "@/features/variants/pages/page-for-not-found-variant";
import { PageForVariantEditing } from "@/features/variants/pages/page-for-variant-editing";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ID_OF_ROUTE_FOR_VARIANT_EDIT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit" as const;

const ComponentForNotFoundVariant = () => {
  const { idOfProject, idOfPrototype } = RouteOfVariant.useParams();
  return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
};

const ComponentForRouteToEditVariant = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
  }

  return (
    <PageForVariantEditing
      breadcrumbs={
        <BreadcrumbsOfVariant
          current="Edit variant"
          project={project}
          prototype={prototype}
          variant={variant}
        />
      }
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      variant={variant}
    />
  );
};

const ComponentForErrorOnRouteToEditVariant = ({ error }: ErrorComponentProps) => {
  const { idOfPrototype } = RouteOfVariant.useParams();

  return (
    <PageForErrorOnRouteOfEntity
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
