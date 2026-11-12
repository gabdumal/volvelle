import { useMemo, useState } from "react";

import { NewEntityButton } from "@/components/entity/new-entity-button";
import { Page } from "@/components/page/page";
import {
  AMOUNT_OF_SKELETON_ITEMS,
  EntityItem,
  EntityItemsGroup,
  EntityItemSkeleton,
} from "@/components/results/entity-item";
import { ResultsEmpty } from "@/components/results/results-empty";
import { ResultsNotFound } from "@/components/results/results-not-found";
import { ResultsNotLoaded } from "@/components/results/results-not-loaded";
import {
  SearchInput,
  SearchInputSkeleton,
} from "@/components/results/search-input";
import { toast } from "@/components/ui/toast";
import { useProjectsQuery } from "@/features/projects/api/project-queries";
import { capitalizeFirst } from "@/lib/capitalize";
import { noResults } from "@/lib/definitions";

import { definitionsOfProject } from "./lib/definitions";

const pageSubtitle = "Your game design workspaces.";

const ListProjects = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const projectsQuery = useProjectsQuery();

  const handleRetry = () => {
    const toastDefinitions = {
      description: "An unexpected error occurred. Please try again.",
      title: `Unable to load ${definitionsOfProject.entity.name.plural}`,
      type: "error",
    };

    projectsQuery.refetch().then(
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

  const projects = useMemo(
    () => projectsQuery.data ?? [],
    [projectsQuery.data],
  );

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();

  const filteredProjects = useMemo(
    () =>
      projects.filter((project) => {
        const searchableText =
          `${project.name} ${project.description}`.toLocaleLowerCase();

        return searchableText.includes(normalizedSearch);
      }),
    [normalizedSearch, projects],
  );

  let searchInput = null;
  let renderedComponent = null;

  if (projectsQuery.isPending) {
    searchInput = <SearchInputSkeleton />;
    renderedComponent = (
      <EntityItemsGroup>
        {Array.from({ length: AMOUNT_OF_SKELETON_ITEMS }, (_, index) => (
          <EntityItemSkeleton key={index} />
        ))}
      </EntityItemsGroup>
    );
  } else if (projectsQuery.isError) {
    renderedComponent = (
      <ResultsNotLoaded
        entityNameInPlural={definitionsOfProject.entity.name.plural}
        propsOfButton={{
          onClick: handleRetry,
        }}
      />
    );
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  } else if (projectsQuery.isSuccess) {
    if (projects.length === noResults) {
      renderedComponent = (
        <ResultsEmpty
          entityDescription={definitionsOfProject.entityDescription}
          entityNameInSingular={definitionsOfProject.entity.name.singular}
          propsOfButton={{
            routeName: definitionsOfProject.routeName,
          }}
        />
      );
    } else {
      searchInput = (
        <SearchInput
          amountOfFilteredResults={filteredProjects.length}
          onChange={(event) => {
            setSearchQuery(event.currentTarget.value);
          }}
        />
      );
      if (filteredProjects.length === noResults) {
        renderedComponent = (
          <ResultsNotFound
            entityNameInPlural={definitionsOfProject.entity.name.plural}
            searchQuery={searchQuery}
          />
        );
      } else {
        renderedComponent = (
          <EntityItemsGroup>
            {filteredProjects.map((project) => (
              <EntityItem
                description={project.description}
                key={project.id}
                name={project.name}
                to={`/${definitionsOfProject.routeName}/${project.id}`}
              />
            ))}
          </EntityItemsGroup>
        );
      }
    }
  }

  return (
    <Page
      propsOfHeader={{
        buttons: [
          <NewEntityButton
            entityNameInSingular={definitionsOfProject.entity.name.singular}
            key="new-entity-button"
            routeName={definitionsOfProject.routeName}
          />,
        ],
        propsOfHeadingSection: {
          subtitle: pageSubtitle,
          title: capitalizeFirst(definitionsOfProject.entity.name.plural),
        },
      }}
    >
      <div className="flex flex-col gap-3">
        {searchInput}
        {renderedComponent}
      </div>
    </Page>
  );
};

export { ListProjects };
