import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { ContentOfPrototypeVariants } from "@/app/composition/content-of-prototype-variants";
import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { PageForPrototypeDetails } from "@/features/prototypes/pages/page-for-prototype-details";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { createAncestorsOfPrototype } from "@/shared/components/resources/ancestors-of-resource-hierarchy";

const ComponentForRouteToDetailPrototype = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const { tab } = RouteOfPrototype.useSearch();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return (
    <PageForPrototypeDetails
      ancestors={createAncestorsOfPrototype(project)}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      renderVariantsContent={(isActive) => (
        <ContentOfPrototypeVariants
          idOfProject={idOfProject}
          idOfPrototype={idOfPrototype}
          isActive={isActive}
        />
      )}
      tab={tab}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/")({
  component: ComponentForRouteToDetailPrototype,
});

export { Route };
