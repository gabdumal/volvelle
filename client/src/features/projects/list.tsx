import { useMemo, useState } from "react";

import { NewEntityButton } from "@/components/new-entity-button";
import { Page } from "@/components/page/page";
import {
  AMOUNT_OF_SKELETON_CARDS,
  EntityCard,
  EntityCardSkeleton,
} from "@/components/results/entity-card";
import { EntityCardsSection } from "@/components/results/entity-cards-section";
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
import { NO_RESULTS } from "@/lib/definitions";

import { definitionsOfProject } from "./lib/definitions";

const PAGE_SUBTITLE = "Your game design workspaces.";

const ListProjects = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const projectsQuery = useProjectsQuery();

  const handleRetry = () => {
    const toastDefinitions = {
      description: "An unexpected error occurred. Please try again.",
      title: `Unable to load ${definitionsOfProject.entityNameInPlural}`,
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
      <EntityCardsSection>
        {Array.from({ length: AMOUNT_OF_SKELETON_CARDS }, (_, index) => (
          <EntityCardSkeleton key={index} />
        ))}
      </EntityCardsSection>
    );
  } else if (projectsQuery.isError) {
    renderedComponent = (
      <ResultsNotLoaded
        entityNameInPlural={definitionsOfProject.entityNameInPlural}
        propsOfButton={{
          onClick: handleRetry,
        }}
      />
    );
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  } else if (projectsQuery.isSuccess) {
    if (projects.length === NO_RESULTS) {
      renderedComponent = (
        <ResultsEmpty
          entityDescription={definitionsOfProject.entityDescription}
          entityNameInSingular={definitionsOfProject.entityNameInSingular}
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
      if (filteredProjects.length === NO_RESULTS) {
        renderedComponent = (
          <ResultsNotFound
            entityNameInPlural={definitionsOfProject.entityNameInPlural}
            searchQuery={searchQuery}
          />
        );
      } else {
        renderedComponent = (
          <EntityCardsSection>
            {filteredProjects.map((project) => (
              <EntityCard
                description={project.description}
                key={project.id}
                name={project.name}
              />
            ))}
          </EntityCardsSection>
        );
      }
    }
  }

  return (
    <Page
      propsOfHeader={{
        buttons: [
          <NewEntityButton
            entityNameInSingular={definitionsOfProject.entityNameInSingular}
            key="new-entity-button"
            routeName={definitionsOfProject.routeName}
          />,
        ],
        propsOfHeadingSection: {
          subtitle: PAGE_SUBTITLE,
          title: capitalizeFirst(definitionsOfProject.entityNameInPlural),
        },
      }}
      width="full"
    >
      <div className="flex flex-col gap-3">
        {searchInput}
        {renderedComponent}
      </div>
    </Page>
  );
};

export { ListProjects };
