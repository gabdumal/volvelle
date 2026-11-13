import { IconRefresh } from "@tabler/icons-react";
import { useMemo, useState } from "react";

import { DestructiveAlert } from "@/components/destructive-alert";
import { ListPage } from "@/components/entity/page/list";
import { EmptyList } from "@/components/list/empty-list";
import {
  AMOUNT_OF_SKELETON_ITEMS,
  List,
  ListItem,
  SkeletonOfListItem,
} from "@/components/list/list";
import { NotFoundResultsInList } from "@/components/list/not-found-results-in-list";
import { NotLoadedResultsInList } from "@/components/list/not-loaded-results-in-list";
import {
  SearchInput,
  SearchInputSkeleton,
} from "@/components/list/search-input";
import { Button } from "@/components/ui/button";
import { useProjectsQuery } from "@/features/projects/api/project-queries";
import { noResults } from "@/lib/definitions";
import { retryQueryWithErrorToast } from "@/lib/retry-query-with-error-toast";

import { definitionsOfProject } from "./lib/definitions";

const LoadingResults = () => (
  <>
    <SearchInputSkeleton />
    <List>
      {Array.from({ length: AMOUNT_OF_SKELETON_ITEMS }, (_, index) => (
        <SkeletonOfListItem key={index} />
      ))}
    </List>
  </>
);

const ListProjects = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const domainQuery = useProjectsQuery();

  const entities = useMemo(() => domainQuery.data ?? [], [domainQuery.data]);
  const thereAreEntities = entities.length !== noResults;

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const filteredEntities = useMemo(
    () =>
      entities.filter((project) => {
        const searchableText =
          `${project.name} ${project.description}`.toLocaleLowerCase();

        return searchableText.includes(normalizedSearch);
      }),
    [normalizedSearch, entities],
  );

  const handleRetry = () => {
    retryQueryWithErrorToast(
      () => domainQuery.refetch(),
      definitionsOfProject.entity.name.plural,
    );
  };

  const renderProjectResults = () => {
    if (!thereAreEntities) {
      return (
        <EmptyList
          entityDescription={definitionsOfProject.entityDescription}
          entityNameInSingular={definitionsOfProject.entity.name.singular}
          propsOfButton={{
            routeName: definitionsOfProject.routeName,
          }}
        />
      );
    }

    const searchInput = (
      <SearchInput
        amountOfFilteredResults={filteredEntities.length}
        onChange={(event) => {
          setSearchQuery(event.currentTarget.value);
        }}
      />
    );

    if (filteredEntities.length === noResults) {
      return (
        <>
          {searchInput}
          <NotFoundResultsInList
            itemNameInPlural={definitionsOfProject.entity.name.plural}
            searchQuery={searchQuery}
          />
        </>
      );
    }

    return (
      <>
        {searchInput}
        <List>
          {filteredEntities.map((project) => (
            <ListItem
              description={project.description}
              key={project.id}
              name={project.name}
              to={`/${definitionsOfProject.routeName}/${project.id}`}
            />
          ))}
        </List>
      </>
    );
  };

  const renderedComponent = (() => {
    switch (domainQuery.status) {
      case "error": {
        if (domainQuery.isLoadingError) {
          return (
            <NotLoadedResultsInList
              itemNameInPlural={definitionsOfProject.entity.name.plural}
              propsOfButton={{
                onClick: handleRetry,
              }}
            />
          );
        }

        return (
          <>
            <DestructiveAlert
              action={
                <Button
                  disabled={domainQuery.isFetching}
                  onClick={handleRetry}
                  size="sm"
                  variant="outline"
                >
                  <IconRefresh />
                  {domainQuery.isFetching ? "Refreshing..." : "Try again"}
                </Button>
              }
              description={`Could not refresh your ${definitionsOfProject.entity.name.plural}. Showing the last loaded results.`}
              title="Refresh error"
            />
            {renderProjectResults()}
          </>
        );
      }

      case "pending": {
        return <LoadingResults />;
      }

      case "success": {
        return renderProjectResults();
      }

      default: {
        return null;
      }
    }
  })();

  return (
    <ListPage
      entityNameInPlural={definitionsOfProject.entity.name.plural}
      entityNameInSingular={definitionsOfProject.entity.name.singular}
      routeName={definitionsOfProject.routeName}
      subtitle="Your game design workspaces."
    >
      {renderedComponent}
    </ListPage>
  );
};

export { ListProjects };
