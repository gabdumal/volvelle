import { useMemo, useState } from "react";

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
import { toast } from "@/components/ui/toast";
import { useProjectsQuery } from "@/features/projects/api/project-queries";
import { noResults } from "@/lib/definitions";

import { definitionsOfProject } from "./lib/definitions";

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
    const toastDefinitions = {
      description: "An unexpected error occurred. Please try again.",
      title: `Unable to load ${definitionsOfProject.entity.name.plural}`,
      type: "error",
    };

    domainQuery.refetch().then(
      (result) => {
        if (result.isError) {
          if (result.error instanceof Error) {
            toastDefinitions.description = result.error.message;
          }
          toast.add(toastDefinitions);
        }
      },
      () => {
        toast.add(toastDefinitions);
      },
    );
  };

  const renderedComponent = (() => {
    if (domainQuery.isPending) {
      return (
        <>
          <SearchInputSkeleton />
          <List>
            {Array.from({ length: AMOUNT_OF_SKELETON_ITEMS }, (_, index) => (
              <SkeletonOfListItem key={index} />
            ))}
          </List>
        </>
      );
    } else if (domainQuery.isError) {
      return (
        <NotLoadedResultsInList
          itemNameInPlural={definitionsOfProject.entity.name.plural}
          propsOfButton={{
            onClick: handleRetry,
          }}
        />
      );
    } else if (!thereAreEntities) {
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
