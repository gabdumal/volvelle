import { IconRefresh } from "@tabler/icons-react";
import { useState } from "react";

import { BoundaryOfQuerySuspense } from "@/components/boundaries-of-query";
import { DestructiveAlert } from "@/components/destructive-alert";
import { EmptyForNotFoundResultsInList } from "@/components/empty/empty-for-not-found-results-in-list";
import { EmptyForNotLoadedResultsInList } from "@/components/empty/empty-for-not-loaded-results-in-list";
import { ListPage } from "@/components/entity/page/list";
import { EmptyList } from "@/components/list/empty-list";
import {
  AMOUNT_OF_SKELETON_ITEMS,
  List,
  ListItem,
  SkeletonOfListItem,
} from "@/components/list/list";
import { SearchInput, SearchInputSkeleton } from "@/components/list/search-input";
import { Button } from "@/components/ui/button";
import { capitalizeFirst } from "@/lib/capitalize";
import { noResults } from "@/lib/definitions";
import { retryQueryWithErrorToast } from "@/lib/retry-query-with-error-toast";

import { useListQueryOfProject } from "../api/queries-of-project";
import { namesOfProject } from "../domain/names-of-project";
import { pathsOfProject, presentationOfProject } from "../presentation/presentation-of-project";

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

const ContentOfListOfProject = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const queryOfProject = useListQueryOfProject();
  const entities = queryOfProject.data;
  const areThereEntities = entities.length !== noResults;

  const handleRetry = () => {
    retryQueryWithErrorToast(
      async () => await queryOfProject.refetch(),
      presentationOfProject.entity.name.plural,
    );
  };

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const filteredEntities = entities.filter((project) => {
    const searchableText = `${project.name} ${project.description}`.toLocaleLowerCase();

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

  const results = (() => {
    if (areThereEntities) {
      if (filteredEntities.length === noResults) {
        return (
          <EmptyForNotFoundResultsInList
            nameOfItemInPlural={presentationOfProject.entity.name.plural}
            searchQuery={searchQuery}
          />
        );
      }
      return (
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
      );
    }
    return (
      <EmptyList
        entityDescription={`${capitalizeFirst(namesOfProject.plural)} keep your game ideas, prototypes, and experiments organized in one place.`}
        nameOfEntityInSingular={presentationOfProject.entity.name.singular}
        propsOfButton={{
          to: pathsOfProject.create,
        }}
      />
    );
  })();

  return (
    <>
      {queryOfProject.isRefetchError && (
        <DestructiveAlert
          action={
            <Button
              disabled={queryOfProject.isFetching}
              onClick={handleRetry}
              size="sm"
              variant="outline"
            >
              <IconRefresh />
              {queryOfProject.isFetching ? "Refreshing..." : "Try again"}
            </Button>
          }
          description={
            `Could not refresh your ${presentationOfProject.entity.name.plural}. ` +
            "Showing the last loaded results."
          }
          title="Unable to refresh"
        />
      )}
      {areThereEntities && searchInput}
      {results}
    </>
  );
};

const ListPageOfProject = () => (
  <ListPage
    nameOfEntityInPlural={presentationOfProject.entity.name.plural}
    nameOfEntityInSingular={presentationOfProject.entity.name.singular}
    subtitle="Your game design workspaces."
    toCreate={pathsOfProject.create}
  >
    <BoundaryOfQuerySuspense
      fallback={<LoadingResultsOfProject />}
      renderError={(_error, retry) => (
        <EmptyForNotLoadedResultsInList
          nameOfItemInPlural={presentationOfProject.entity.name.plural}
          propsOfButton={{
            onClick: retry,
          }}
        />
      )}
    >
      <ContentOfListOfProject />
    </BoundaryOfQuerySuspense>
  </ListPage>
);

export { ListPageOfProject };
