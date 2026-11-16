import { IconRefresh } from "@tabler/icons-react";
import { useState } from "react";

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
import { capitalizeFirst } from "@/lib/capitalize";
import { noResults } from "@/lib/definitions";
import { retryQueryWithErrorToast } from "@/lib/retry-query-with-error-toast";

import { useListQueryOfProject } from "./api/queries-of-project";
import { namesOfProject } from "./domain/names-of-project";
import {
  pathsOfProject,
  presentationOfProject,
} from "./presentation/presentation-of-project";

const LoadingResultsOfProject = () => (
  <>
    <SearchInputSkeleton />
    <List>
      {Array.from({ length: AMOUNT_OF_SKELETON_ITEMS }, (_, index) => (
        <SkeletonOfListItem key={index} />
      ))}
    </List>
  </>
);

const ListPageOfProject = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const domainQuery = useListQueryOfProject();

  const handleRetry = () => {
    retryQueryWithErrorToast(
      () => domainQuery.refetch(),
      presentationOfProject.entity.name.plural,
    );
  };

  const renderProjectResults = () => {
    const entities = domainQuery.data ?? [];
    const thereAreEntities = entities.length !== noResults;

    if (!thereAreEntities) {
      return (
        <EmptyList
          entityDescription={`${capitalizeFirst(namesOfProject.plural)} keep your game ideas, prototypes, and experiments organized in one place.`}
          entityNameInSingular={presentationOfProject.entity.name.singular}
          propsOfButton={{
            routeName: presentationOfProject.routeName,
          }}
        />
      );
    }

    const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
    const filteredEntities = entities.filter((project) => {
      const searchableText =
        `${project.name} ${project.description}`.toLocaleLowerCase();

      return searchableText.includes(normalizedSearch);
    });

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
            itemNameInPlural={presentationOfProject.entity.name.plural}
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
              to={pathsOfProject.detail(project.id)}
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
              itemNameInPlural={presentationOfProject.entity.name.plural}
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
              description={
                `Could not refresh your ${presentationOfProject.entity.name.plural}. ` +
                "Showing the last loaded results."
              }
              title="Unable to refresh"
            />
            {renderProjectResults()}
          </>
        );
      }

      case "pending": {
        return <LoadingResultsOfProject />;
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
      entityNameInPlural={presentationOfProject.entity.name.plural}
      entityNameInSingular={presentationOfProject.entity.name.singular}
      routeName={presentationOfProject.routeName}
      subtitle="Your game design workspaces."
    >
      {renderedComponent}
    </ListPage>
  );
};

export { ListPageOfProject };
