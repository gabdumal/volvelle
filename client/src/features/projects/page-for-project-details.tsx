import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Suspense } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useDeleteMutationOfProject } from "@/features/projects/api/mutations-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { BreadcrumbsOfProject } from "@/features/projects/navigation/breadcrumbs-of-project";
import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/definition-of-prototype";
import { TableOfPrototypes } from "@/features/prototypes/tables/table-of-prototypes";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPageForProjectDetails {
  onSearchChange: (value: string) => void;
  project: DtoOfProject;
  queryOfSearch: string;
}

interface PropsOfContentOfPrototypes {
  idOfProject: string;
  onSearchChange: (value: string) => void;
  queryOfSearch: string;
}

const ContentOfPrototypes = ({
  idOfProject,
  onSearchChange,
  queryOfSearch,
}: PropsOfContentOfPrototypes) => {
  const { data: prototypes } = useSuspenseQuery(queriesOfPrototype.list(idOfProject));

  if (prototypes.length === EMPTY) {
    return (
      <EmptyStateForCollection
        description="Add a Ludii description to start exploring the rule configurations for this game."
        nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      />
    );
  }

  return (
    <TableOfPrototypes
      data={prototypes}
      onSearchChange={onSearchChange}
      valueOfSearch={queryOfSearch}
    />
  );
};

const PageForProjectDetails = ({
  onSearchChange,
  project,
  queryOfSearch,
}: PropsOfPageForProjectDetails) => {
  const deleteMutation = useDeleteMutationOfProject();
  const navigate = useNavigate();

  const deleteRecord = async () => await deleteMutation.mutateAsync(project.id);
  const handleDeleteSuccess = async () => {
    await navigate({ to: "/projects" });
  };

  return (
    <Page
      actions={
        <ActionsForResourceDetail
          deleteRecord={deleteRecord}
          editLink={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject/edit" />}
          isDeleting={deleteMutation.isPending}
          nameOfRecord={project.name}
          namesOfEntity={DEFINITION_OF_PROJECT.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfProject current={project.name} />}
      subtitle="Project workspace and prototypes."
      title={project.name}
      width="full"
    >
      <SectionOfResourceDetails notes={project.notes} />
      <Section
        actions={
          <ContainerOfButtons>
            <Button
              nativeButton={false}
              render={
                <Link
                  params={{ idOfProject: project.id }}
                  to="/projects/$idOfProject/prototypes/create"
                />
              }
              size="sm"
            >
              <IconPlus aria-hidden="true" />
              New prototype
            </Button>
          </ContainerOfButtons>
        }
        subtitle="Ludii descriptions and their generated game variants."
        title="Prototypes"
      >
        <Suspense fallback={<SkeletonOfDataTable />}>
          <ContentOfPrototypes
            idOfProject={project.id}
            onSearchChange={onSearchChange}
            queryOfSearch={queryOfSearch}
          />
        </Suspense>
      </Section>
    </Page>
  );
};

export { PageForProjectDetails };
export type { PropsOfPageForProjectDetails };
