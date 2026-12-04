import { createFileRoute } from "@tanstack/react-router";

import { createAncestorsOfVariant } from "@/app/composition/ancestors-of-resource-hierarchy";
import { useVariantRouteContext } from "@/app/composition/use-variant-route-context";
import { SectionOfSimulationsForVariant } from "@/features/simulations/components/section-of-simulations-for-variant";
import { PageForNotFoundVariant } from "@/features/variants/pages/page-for-not-found-variant";
import { PageForVariantDetails } from "@/features/variants/pages/page-for-variant-details";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";

const ComponentForRouteToDetailVariant = () => {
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
    <PageForVariantDetails
      ancestors={createAncestorsOfVariant(project, prototype)}
      idOfProject={idOfProject}
      variant={variant}
    >
      <SectionOfSimulationsForVariant
        idOfProject={project.id}
        idOfPrototype={prototype.id}
        idOfVariant={variant.id}
      />
    </PageForVariantDetails>
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/",
)({
  component: ComponentForRouteToDetailVariant,
});

export { Route };
