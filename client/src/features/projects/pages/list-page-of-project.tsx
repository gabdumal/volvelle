import { useRouteRegistry } from "@app/router/route-registry-context";
import { EntityList } from "@entities/components/entity-list";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { queriesOfProject } from "@features/projects/api/project.queries";
import { BoundaryOfQuerySuspense } from "@shared/components/feedback/query-boundary";
import { Page } from "@shared/components/layout/page";
import { EmptyForNotFoundResultsInList } from "@shared/components/lists/empty-for-not-found-results-in-list";
import { EmptyForNotLoadedResultsInList } from "@shared/components/lists/empty-for-not-loaded-results-in-list";
import { EmptyList } from "@shared/components/lists/empty-list";
import {
  AMOUNT_OF_SKELETON_ITEMS,
  List,
  ListItem,
  SkeletonOfListItem,
} from "@shared/components/lists/list";
import { SearchInput, SearchInputSkeleton } from "@shared/components/lists/search-input";
import { Button } from "@shared/components/ui/button";
import { capitalizeFirst } from "@shared/lib/strings";
import { EMPTY } from "@shared/lib/utils";
import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useMemo } from "react";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const LoadingResultsOfProject = () => (
  <div className="flex flex-col gap-3">
    <SearchInputSkeleton />
    <List>
      {Array.from({ length: AMOUNT_OF_SKELETON_ITEMS }, (_item, itemIndex) => (
        <SkeletonOfListItem key={itemIndex} />
      ))}
    </List>
  </div>
);

const ContentOfListOfProject = ({
  onSearchChange,
  searchQuery,
}: {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) => {
  const { data: projects } = useSuspenseQuery(queriesOfProject.list());
  const routeRegistry = useRouteRegistry();
  const filteredEntities = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
    return projects.filter((project) =>
      `${project.name} ${project.description}`.toLocaleLowerCase().includes(normalizedSearch),
    );
  }, [projects, searchQuery]);
  const listIsEmpty = projects.length === EMPTY;

  let searchInput: ReactNode = null;
  if (!listIsEmpty) {
    searchInput = (
      <SearchInput
        amountOfFilteredResults={filteredEntities.length}
        aria-label={`Search ${PROJECT_DEFINITION.names.plural}`}
        onChange={(event) => {
          onSearchChange(event.currentTarget.value);
        }}
        value={searchQuery}
      />
    );
  }

  let emptyState: ReactNode = null;
  if (listIsEmpty) {
    emptyState = (
      <EmptyList
        action={
          <Button
            nativeButton={false}
            render={<Link to={routeRegistry.projects.create.to} />}
            size="sm"
          >
            <IconPlus />
            New {PROJECT_DEFINITION.names.singular}
          </Button>
        }
        description={`${capitalizeFirst(PROJECT_DEFINITION.names.plural)} keep your game ideas, prototypes, and experiments organized in one place.`}
        entityName={PROJECT_DEFINITION.names.singular}
      />
    );
  } else {
    emptyState = (
      <EmptyForNotFoundResultsInList
        nameOfItemInPlural={PROJECT_DEFINITION.names.plural}
        searchQuery={searchQuery}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {searchInput}
      <EntityList
        empty={emptyState}
        getKey={(project) => project.id}
        items={filteredEntities}
        renderItem={(project) => (
          <ListItem
            description={project.description}
            name={project.name}
            render={
              <Link params={{ idOfProject: project.id }} to={routeRegistry.projects.detail.to} />
            }
          />
        )}
      />
    </div>
  );
};

const ListPageOfProject = ({
  onSearchChange,
  searchQuery,
}: {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) => {
  const routeRegistry = useRouteRegistry();

  return (
    <Page
      actions={
        <Button
          nativeButton={false}
          render={<Link to={routeRegistry.projects.create.to} />}
          size="sm"
        >
          <IconPlus />
          New {PROJECT_DEFINITION.names.singular}
        </Button>
      }
      subtitle="Your game design workspaces."
      title={capitalizeFirst(PROJECT_DEFINITION.names.plural)}
    >
      <BoundaryOfQuerySuspense
        fallback={<LoadingResultsOfProject />}
        renderError={(_error, retry) => (
          <EmptyForNotLoadedResultsInList
            nameOfItemInPlural={PROJECT_DEFINITION.names.plural}
            onRetry={retry}
          />
        )}
      >
        <ContentOfListOfProject onSearchChange={onSearchChange} searchQuery={searchQuery} />
      </BoundaryOfQuerySuspense>
    </Page>
  );
};

export { ListPageOfProject };
