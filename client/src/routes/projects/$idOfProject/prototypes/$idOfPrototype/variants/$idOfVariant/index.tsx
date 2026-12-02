import { createFileRoute } from "@tanstack/react-router";

import { PageForNotFoundVariant } from "@/features/variants/components/page-for-not-found-variant";
import { useContextOfVariant } from "@/features/variants/hooks/use-context-of-variant";
import { PageForVariantDetails } from "@/features/variants/page-for-variant-details";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";

const ComponentForRouteToDetailVariant = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { project, prototype, variant } = useContextOfVariant({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
  }

  return <PageForVariantDetails project={project} prototype={prototype} variant={variant} />;
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/",
)({
  component: ComponentForRouteToDetailVariant,
});

export { Route };
