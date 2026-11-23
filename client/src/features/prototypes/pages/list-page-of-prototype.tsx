import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useMemo } from "react";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { EntityList } from "@/entities/components/entity-list";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { filterEntitiesOfQuery } from "@/entities/filter-entities-of-query";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { Route as routeOfProject } from "@/routes/projects/$idOfProject/route";
import { BoundaryOfQuerySuspense } from "@/shared/components/feedback/query-boundary";
import { Page } from "@/shared/components/layout/page";
import { EmptyForNotFoundResultsInList } from "@/shared/components/lists/empty-for-not-found-results-in-list";
import { EmptyForNotLoadedResultsInList } from "@/shared/components/lists/empty-for-not-loaded-results-in-list";
import { EmptyList } from "@/shared/components/lists/empty-list";
import { ListItem } from "@/shared/components/lists/list";
import { SearchInput } from "@/shared/components/lists/search-input";
import { SkeletonOfEntityList } from "@/shared/components/lists/skeleton-of-entity-list";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

const nameOfPrototypeInSingular = getNameOfEntity(DEFINITION_OF_PROTOTYPE);
const nameOfPrototypeInPlural = getNameOfEntity(DEFINITION_OF_PROTOTYPE, {
  grammaticalNumber: "plural",
});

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
  const filteredEntities = useMemo(
    () => filterEntitiesOfQuery(prototypes, searchQuery),
    [prototypes, searchQuery],
  );
  const listIsEmpty = prototypes.length === EMPTY;

  let searchInput: ReactNode = null;
  if (!listIsEmpty) {
    searchInput = (
      <SearchInput
        amountOfFilteredResults={filteredEntities.length}
        aria-label={`Search ${nameOfPrototypeInPlural}`}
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
            New {nameOfPrototypeInSingular}
          </Button>
        }
        definition={DEFINITION_OF_PROTOTYPE}
        description={`${capitalizeFirst(nameOfPrototypeInPlural)} associated with ${nameOfProject} hold game ideas and source prototypes in one place.`}
      />
    );
  } else {
    emptyState = (
      <EmptyForNotFoundResultsInList
        definition={DEFINITION_OF_PROTOTYPE}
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
          New {nameOfPrototypeInSingular}
        </Button>
      }
      subtitle={`${capitalizeFirst(nameOfPrototypeInPlural)} associated with ${project.name}.`}
      title={capitalizeFirst(nameOfPrototypeInPlural)}
    >
      <BoundaryOfQuerySuspense
        fallback={<SkeletonOfEntityList />}
        renderError={(_error, retry) => (
          <EmptyForNotLoadedResultsInList definition={DEFINITION_OF_PROTOTYPE} onRetry={retry} />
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
