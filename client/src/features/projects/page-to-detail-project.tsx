import { IconPencil, IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Suspense } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useDeleteMutationOfProject } from "@/features/projects/api/project.mutations";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { PrototypesTable } from "@/features/prototypes/tables/prototypes-table";
import { DataTableSkeleton } from "@/shared/components/collections/data-table/data-table-skeleton";
import { EmptyCollection } from "@/shared/components/collections/empty-collection";
import { DialogToDeleteEntity } from "@/shared/components/details/dialog-to-delete-entity";
import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ResourceBreadcrumbs } from "@/shared/components/resources/resource-breadcrumbs";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPageToDetailProject {
  onSearchChange: (value: string) => void;
  project: DtoOfProject;
  searchQuery: string;
}

interface PropsOfContentOfPrototypes {
  idOfProject: string;
  onSearchChange: (value: string) => void;
  searchQuery: string;
}

const ContentOfPrototypes = ({
  idOfProject,
  onSearchChange,
  searchQuery,
}: PropsOfContentOfPrototypes) => {
  const { data: prototypes } = useSuspenseQuery(queriesOfPrototype.list(idOfProject));

  if (prototypes.length === EMPTY) {
    return (
      <EmptyCollection
        description="Add a Ludii description to start exploring the rule configurations for this game."
        nameOfEntity="prototype"
      />
    );
  }

  return (
    <PrototypesTable
      data={prototypes}
      idOfProject={idOfProject}
      onSearchChange={onSearchChange}
      searchValue={searchQuery}
    />
  );
};

const PageToDetailProject = ({
  onSearchChange,
  project,
  searchQuery,
}: PropsOfPageToDetailProject) => {
  const deleteMutation = useDeleteMutationOfProject();
  const navigate = useNavigate();

  const deleteRecord = async () => await deleteMutation.mutateAsync(project.id);
  const handleDeleteSuccess = async () => {
    await navigate({ to: "/projects" });
  };

  return (
    <Page
      actions={
        <>
          <Button
            nativeButton={false}
            render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject/edit" />}
            size="sm"
            variant="outline"
          >
            <IconPencil aria-hidden="true" />
            Edit
          </Button>
          <DialogToDeleteEntity
            deleteRecord={deleteRecord}
            isDeleting={deleteMutation.isPending}
            nameOfRecord={project.name}
            namesOfEntity={DEFINITION_OF_PROJECT.names}
            onSuccess={handleDeleteSuccess}
          />
        </>
      }
      breadcrumbs={
        <ResourceBreadcrumbs
          ancestors={[{ id: "projects", label: "Projects", render: <Link to="/projects" /> }]}
          current={project.name}
        />
      }
      subtitle="Project workspace and prototypes."
      title={project.name}
      width="full"
    >
      {project.notes.length > EMPTY ? (
        <Section title="Notes">
          <p className="text-sm whitespace-pre-wrap text-muted-foreground">{project.notes}</p>
        </Section>
      ) : null}
      <Section
        actions={
          <ButtonsContainer>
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
          </ButtonsContainer>
        }
        subtitle="Ludii descriptions and their generated game variants."
        title="Prototypes"
      >
        <Suspense fallback={<DataTableSkeleton />}>
          <ContentOfPrototypes
            idOfProject={project.id}
            onSearchChange={onSearchChange}
            searchQuery={searchQuery}
          />
        </Suspense>
      </Section>
    </Page>
  );
};

export { PageToDetailProject };
export type { PropsOfPageToDetailProject };
