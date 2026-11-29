import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { queriesOfVariant } from "@/features/variants/api/variant.queries";
import { PageForVariantIsNotFound } from "@/features/variants/components/page-for-variant-is-not-found";
import { PageToDetailVariant } from "@/features/variants/page-to-detail-variant";
import { Route as VariantRoute } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";

const ComponentForRouteToDetailVariant = () => {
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

  return <PageToDetailVariant project={project} prototype={prototype} variant={variant} />;
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/",
)({
  component: ComponentForRouteToDetailVariant,
});

export { Route };
