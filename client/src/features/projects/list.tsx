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
import { useProjectsQuery } from "@/features/projects/api/project-queries";
import { capitalizeFirst } from "@/lib/capitalize";

const NO_RESULTS = 0;
const ROUTE_NAME = "project";
const ENTITY_NAME_IN_SINGULAR = "project";
const ENTITY_NAME_IN_PLURAL = "projects";
const ENTITY_DESCRIPTION =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

const ListProjects = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const projectsQuery = useProjectsQuery();

  const projects = projectsQuery.data ?? [];
  //   const projects = [
  //     {
  //       description:
  //         "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Ut ornare justo in felis gravida consequat.",
  //       id: "1",
  //       name: "Chess",
  //     },
  //     {
  //       description:
  //         "Ut dapibus quam nec tellus rutrum, eget aliquet massa eleifend.",
  //       id: "2",
  //       name: "Go",
  //     },
  //     {
  //       description: "Ut enim mi, cursus et orci at, pulvinar tempor leo.",
  //       id: "3",
  //       name: "Connect4",
  //     },
  //     {
  //       description: "",
  //       id: "4",
  //       name: "Uno Go",
  //     },
  //   ] satisfies ProjectDto[];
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
        entityNameInPlural={ENTITY_NAME_IN_PLURAL}
        propsOfButton={{
          onClick: () => {
            void projectsQuery.refetch();
          },
        }}
      />
    );
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  } else if (projectsQuery.isSuccess) {
    if (projects.length === NO_RESULTS) {
      renderedComponent = (
        <ResultsEmpty
          entityDescription={ENTITY_DESCRIPTION}
          entityNameInSingular={ENTITY_NAME_IN_SINGULAR}
          propsOfButton={{
            routeName: ROUTE_NAME,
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
            entityNameInPlural={ENTITY_NAME_IN_PLURAL}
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
        propsOfButtonsSection: {
          children: [
            <NewEntityButton
              entityNameInSingular={ENTITY_NAME_IN_SINGULAR}
              key="new-entity-button"
              routeName={ROUTE_NAME}
            />,
          ],
        },
        propsOfHeadingSection: {
          subtitle: "Your game design workspaces, all in one place.",
          title: capitalizeFirst(ENTITY_NAME_IN_PLURAL),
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
