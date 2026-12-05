import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Link,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import { createAncestorsOfProject } from "@/app/composition/ancestors-of-resource-hierarchy";
import { ContentOfProjectPrototypes } from "@/app/composition/content-of-project-prototypes";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { PageForProjectDetails } from "@/features/projects/pages/page-for-project-details";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerForChangingCollectionSearch,
} from "@/shared/router/search-for-collection";

const ComponentForRouteToDetailProject = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const { searchTerm: termOfSearch } = useSearch({ from: "/projects/$idOfProject/" });
  const navigate = useNavigate({ from: "/projects/$idOfProject/" });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  const handleSearchChange = createHandlerForChangingCollectionSearch(async (termOfSearch) => {
    await navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: termOfSearch }),
    });
  });

  return (
    <PageForProjectDetails ancestors={createAncestorsOfProject()} project={project}>
      <Section
        actions={
          <ContainerOfButtons>
            <Button
              nativeButton={false}
              render={
                <Link params={{ idOfProject }} to="/projects/$idOfProject/prototypes/create" />
              }
              size="sm"
            >
              <IconPlus aria-hidden="true" />
              New prototype
            </Button>
          </ContainerOfButtons>
        }
        title="Prototypes"
      >
        <ContentOfProjectPrototypes
          idOfProject={idOfProject}
          onSearchChange={handleSearchChange}
          queryOfSearch={termOfSearch}
        />
      </Section>
    </PageForProjectDetails>
  );
};

/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/$idOfProject/")({
  component: ComponentForRouteToDetailProject,
  validateSearch: SCHEMA_OF_SEARCH_OF_COLLECTION,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_COLLECTION)],
  },
  // Search filtering is client-side; the prototype collection does not depend on it.
  loaderDeps: () => ({}),
  loader: async ({ abortController, context, params, preload }) => {
    await startQueryWithDevelopmentState({
      abortController,
      idOfRoute: "/projects/$idOfProject",
      optionsOfQuery: queriesOfPrototype.list(params.idOfProject),
      preload,
      queryClient: context.queryClient,
    });
    return null;
  },
});
/* oxlint-enable sort-keys */

export { Route };
