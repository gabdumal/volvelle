import { IconPencil } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { DeleteEntityDialog } from "@/entities/components/delete-entity-dialog";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { getDescriptionOfEntity } from "@/entities/description-of-entity";
import { DEFINITION_OF_PROJECT, DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { useDeleteMutationOfProject } from "@/features/projects/api/project.mutations";
import { Route as routeOfProject } from "@/routes/projects/$idOfProject/route";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

const nameOfProjectInSingular = getNameOfEntity(DEFINITION_OF_PROJECT);
const nameOfPrototypeInPlural = getNameOfEntity(DEFINITION_OF_PROTOTYPE, {
  grammaticalNumber: "plural",
});

const DetailPageOfProject = () => {
  const { project } = routeOfProject.useRouteContext();
  const routeRegistry = useRouteRegistry();
  const navigate = useNavigate();
  const deleteMutation = useDeleteMutationOfProject();

  return (
    <Page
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
      subtitle={`Review this ${nameOfProjectInSingular}'s details.`}
      title={project.name}
    >
      <div className="flex flex-col gap-3">
        <Section title="Description">
          <p>{getDescriptionOfEntity(project.description)}</p>
        </Section>
        <Section
          subtitle={`Explore the source ${nameOfPrototypeInPlural} belonging to this ${nameOfProjectInSingular}.`}
          title={capitalizeFirst(nameOfPrototypeInPlural)}
        >
          <div className="flex flex-wrap gap-1 *:grow *:basis-39">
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
          </div>
        </Section>
      </div>
    </Page>
  );
};

export { DetailPageOfProject };
