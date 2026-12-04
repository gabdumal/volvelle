import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { createAncestorsOfPrototype } from "@/app/composition/ancestors-of-resource-hierarchy";
import { ContentOfPrototypeVariants } from "@/app/composition/content-of-prototype-variants";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { PageForPrototypeDetails } from "@/features/prototypes/pages/page-for-prototype-details";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";

const ComponentForRouteToDetailPrototype = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const { tab } = RouteOfPrototype.useSearch();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );

  return (
    <PageForPrototypeDetails
      ancestors={createAncestorsOfPrototype(project)}
      prototype={prototype}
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
