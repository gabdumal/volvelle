import { useRouteRegistry } from "@app/router/route-registry-context";
import { EntityList } from "@entities/components/entity-list";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { queriesOfPrototype } from "@features/prototypes/api/prototype.queries";
import { Route as routeOfProject } from "@routes/projects/$idOfProject/route";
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

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const LoadingResultsOfPrototype = () => (
  <div className="flex flex-col gap-3">
    <SearchInputSkeleton />
    <List>
      {Array.from({ length: AMOUNT_OF_SKELETON_ITEMS }, (_item, itemIndex) => (
        <SkeletonOfListItem key={itemIndex} />
      ))}
    </List>
  </div>
);

const ContentOfListOfPrototype = ({
  idOfProject,
  nameOfProject,
  onSearchChange,
  searchQuery,
}: {
  idOfProject: string;
  nameOfProject: string;
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) => {
  const { data: prototypes } = useSuspenseQuery(queriesOfPrototype.list(idOfProject));
  const routeRegistry = useRouteRegistry();
  const filteredEntities = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
    return prototypes.filter((prototype) =>
      `${prototype.name} ${prototype.description}`.toLocaleLowerCase().includes(normalizedSearch),
    );
  }, [prototypes, searchQuery]);
  const listIsEmpty = prototypes.length === EMPTY;

  let searchInput: ReactNode = null;
  if (!listIsEmpty) {
    searchInput = (
      <SearchInput
        amountOfFilteredResults={filteredEntities.length}
        aria-label={`Search ${PROTOTYPE_DEFINITION.names.plural}`}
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
            render={
              <Link params={{ idOfProject }} to={routeRegistry.projects.prototypes.create.to} />
            }
            size="sm"
          >
            <IconPlus />
            New {PROTOTYPE_DEFINITION.names.singular}
          </Button>
        }
        description={`${capitalizeFirst(PROTOTYPE_DEFINITION.names.plural)} associated with ${nameOfProject} hold game ideas and source prototypes in one place.`}
        entityName={PROTOTYPE_DEFINITION.names.singular}
      />
    );
  } else {
    emptyState = (
      <EmptyForNotFoundResultsInList
        nameOfItemInPlural={PROTOTYPE_DEFINITION.names.plural}
        searchQuery={searchQuery}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {searchInput}
      <EntityList
        empty={emptyState}
        getKey={(prototype) => prototype.id}
        items={filteredEntities}
        renderItem={(prototype) => (
          <ListItem
            description={prototype.description}
            name={prototype.name}
            render={
              <Link
                params={{ idOfProject, idOfPrototype: prototype.id }}
                to={routeRegistry.projects.prototypes.detail.to}
              />
            }
          />
        )}
      />
    </div>
  );
};

const ListPageOfPrototype = ({
  onSearchChange,
  searchQuery,
}: {
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) => {
  const { project } = routeOfProject.useRouteContext();
  const routeRegistry = useRouteRegistry();

  return (
    <Page
      actions={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{ idOfProject: project.id }}
              to={routeRegistry.projects.prototypes.create.to}
            />
          }
          size="sm"
        >
          <IconPlus />
          New {PROTOTYPE_DEFINITION.names.singular}
        </Button>
      }
      subtitle={`${capitalizeFirst(PROTOTYPE_DEFINITION.names.plural)} associated with ${project.name}.`}
      title={capitalizeFirst(PROTOTYPE_DEFINITION.names.plural)}
    >
      <BoundaryOfQuerySuspense
        fallback={<LoadingResultsOfPrototype />}
        renderError={(_error, retry) => (
          <EmptyForNotLoadedResultsInList
            nameOfItemInPlural={PROTOTYPE_DEFINITION.names.plural}
            onRetry={retry}
          />
        )}
      >
        <ContentOfListOfPrototype
          idOfProject={project.id}
          nameOfProject={project.name}
          onSearchChange={onSearchChange}
          searchQuery={searchQuery}
        />
      </BoundaryOfQuerySuspense>
    </Page>
  );
};

export { ListPageOfPrototype };
