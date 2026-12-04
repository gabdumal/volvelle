import { createFileRoute } from "@tanstack/react-router";

import { useVariantRouteContext } from "@/app/composition/use-variant-route-context";
import { SectionOfSimulationsForVariant } from "@/features/simulations/components/section-of-simulations-for-variant";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { PageForNotFoundVariant } from "@/features/variants/pages/page-for-not-found-variant";
import { PageForVariantDetails } from "@/features/variants/pages/page-for-variant-details";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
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
      breadcrumbs={
        <BreadcrumbsOfVariant
          current={labelOfVariant(variant)}
          project={project}
          prototype={prototype}
        />
      }
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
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
