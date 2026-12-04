import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { Suspense } from "react";

import { createAncestorsOfProject } from "@/app/composition/ancestors-of-resource-hierarchy";
import { ContentOfProjectPrototypes } from "@/app/composition/content-of-project-prototypes";
import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { PageForProjectDetails } from "@/features/projects/pages/page-for-project-details";
import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/definition-of-prototype";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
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
        <Suspense fallback={<SkeletonOfDataTable />}>
          <ContentOfProjectPrototypes
            idOfProject={idOfProject}
            onSearchChange={handleSearchChange}
            queryOfSearch={termOfSearch}
          />
        </Suspense>
      </Section>
    </PageForProjectDetails>
  );
};

const ComponentForErrorOnRouteToDetailProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = RouteOfProject.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      idOfRoute="/projects/$idOfProject/"
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.plural}
      optionsOfQuery={queriesOfPrototype.list(idOfProject)}
    />
  );
};

/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/$idOfProject/")({
  component: ComponentForRouteToDetailProject,
  errorComponent: ComponentForErrorOnRouteToDetailProject,
  validateSearch: SCHEMA_OF_SEARCH_OF_COLLECTION,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_COLLECTION)],
  },
});
/* oxlint-enable sort-keys */

export { Route };
