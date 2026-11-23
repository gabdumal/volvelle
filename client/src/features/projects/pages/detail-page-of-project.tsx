import { IconPencil } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { DeleteEntityDialog } from "@/entities/components/delete-entity-dialog";
import { DetailPageOfEntity } from "@/entities/components/detail-page-of-entity";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT, DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { useDeleteMutationOfProject } from "@/features/projects/api/project.mutations";
import { Route as routeOfProject } from "@/routes/projects/$idOfProject/route";
import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

const nameOfProjectInSingular = getNameOfEntity(DEFINITION_OF_PROJECT);
const nameOfPrototypeInPlural = getNameOfEntity(DEFINITION_OF_PROTOTYPE, {
  grammaticalNumber: "plural",
});

const DetailPageOfProject = () => {
  const project = routeOfProject.useLoaderData();
  const routeRegistry = useRouteRegistry();
  const navigate = useNavigate();
  const deleteMutation = useDeleteMutationOfProject();

  return (
    <DetailPageOfEntity
      actions={[
        <Button
          key="edit"
          nativeButton={false}
          render={<Link params={{ idOfProject: project.id }} to={routeRegistry.projects.edit.to} />}
          size="sm"
          variant="outline"
        >
          <IconPencil />
          Edit
        </Button>,
        <DeleteEntityDialog
          definition={DEFINITION_OF_PROJECT}
          deleteRecord={async () => {
            await deleteMutation.mutateAsync(project.id);
          }}
          isDeleting={deleteMutation.isPending}
          key="delete"
          nameOfRecord={project.name}
          onSuccess={async () => {
            await navigate({ to: routeRegistry.projects.root.to });
          }}
        />,
      ]}
      entity={project}
      subtitle={`Review this ${nameOfProjectInSingular}'s details.`}
    >
      <Section
        subtitle={`Explore the source ${nameOfPrototypeInPlural} belonging to this ${nameOfProjectInSingular}.`}
        title={capitalizeFirst(nameOfPrototypeInPlural)}
      >
        <ButtonsContainer>
          <Button
            nativeButton={false}
            render={
              <Link
                params={{ idOfProject: project.id }}
                to={routeRegistry.projects.prototypes.root.to}
              />
            }
            size="sm"
          >
            Open {nameOfPrototypeInPlural}
          </Button>
        </ButtonsContainer>
      </Section>
    </DetailPageOfEntity>
  );
};

export { DetailPageOfProject };
