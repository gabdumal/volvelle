import { IconPencil } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useDeleteMutationOfProject } from "@/features/projects/api/project.mutations";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { NAMES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/names";
import { DialogToDeleteEntity } from "@/shared/components/details/dialog-to-delete-entity";
import { PageToDetailEntity } from "@/shared/components/details/page-to-detail-entity";
import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPageToDetailProject {
  project: DtoOfProject;
}

const PageToDetailProject = ({ project }: PropsOfPageToDetailProject) => {
  const deleteMutation = useDeleteMutationOfProject();
  const navigate = useNavigate();

  const deleteRecord = async () => await deleteMutation.mutateAsync(project.id);
  const handleDeleteSuccess = async () => {
    await navigate({ to: "/projects" });
  };

  return (
    <PageToDetailEntity
      actions={
        <>
          <Button
            nativeButton={false}
            render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject/edit" />}
            size="sm"
            variant="outline"
          >
            <IconPencil />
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
      namesOfEntity={DEFINITION_OF_PROJECT.names}
      subtitle="Review this project's details."
    >
      <Section title="Name">
        <p>{project.name}</p>
      </Section>
      <Section title="Notes">
        <p>{project.notes.length > EMPTY ? project.notes : "No notes provided."}</p>
      </Section>
      <Section
        subtitle={`Explore this ${DEFINITION_OF_PROJECT.names.singular}'s ${NAMES_OF_PROTOTYPE.plural}.`}
        title={capitalizeFirst(NAMES_OF_PROTOTYPE.plural)}
      >
        <ButtonsContainer>
          <Button
            nativeButton={false}
            // TODO: Link to the Prototype list route when its pages are added.
            render={<Link params={{ idOfProject: project.id }} to="/" />}
            size="xs"
          >
            Open {NAMES_OF_PROTOTYPE.plural}
          </Button>
        </ButtonsContainer>
      </Section>
    </PageToDetailEntity>
  );
};

export { PageToDetailProject };
export type { PropsOfPageToDetailProject };
