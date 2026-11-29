import { useSuspenseQuery } from "@tanstack/react-query";
import { type ErrorComponentProps, createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { queriesOfVariant } from "@/features/variants/api/variant.queries";
import { PageForVariantIsNotFound } from "@/features/variants/components/page-for-variant-is-not-found";
import { PageToEditVariant } from "@/features/variants/page-to-edit-variant";
import { DEFINITION_OF_VARIANT } from "@/features/variants/variant.definition";
import { Route as VariantRoute } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loaderForDevelopmentRouteState } from "@/shared/router/development-route-state";

const ROUTE_ID_OF_VARIANT_EDIT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit" as const;

const ComponentForRouteToEditVariant = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = VariantRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );
  const { data: catalogue } = useSuspenseQuery(queriesOfVariant.catalogue(idOfPrototype));
  const variant = catalogue.variants.find((candidate) => candidate.id === idOfVariant);

  if (typeof variant === "undefined") {
    return <PageForVariantIsNotFound />;
  }

  return <PageToEditVariant project={project} prototype={prototype} variant={variant} />;
};

const ComponentForErrorOnRouteToEditVariant = ({ error }: ErrorComponentProps) => {
  const { idOfPrototype } = VariantRoute.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_VARIANT}
      error={error}
      nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
      queryOptions={queriesOfVariant.catalogue(idOfPrototype)}
      routeId={ROUTE_ID_OF_VARIANT_EDIT}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit",
)({
  component: ComponentForRouteToEditVariant,
  errorComponent: ComponentForErrorOnRouteToEditVariant,
  loader: loaderForDevelopmentRouteState(ROUTE_ID_OF_VARIANT_EDIT),
  notFoundComponent: PageForVariantIsNotFound,
});

export { Route };
