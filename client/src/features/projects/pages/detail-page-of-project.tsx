import { useRouteRegistry } from "@app/router/route-registry-context";
import { DeleteEntityDialog } from "@entities/components/delete-entity-dialog";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { useDeleteMutationOfProject } from "@features/projects/api/project.mutations";
import { Route as routeOfProject } from "@routes/projects/$idOfProject/route";
import { Page } from "@shared/components/layout/page";
import { Section } from "@shared/components/layout/section";
import { Button } from "@shared/components/ui/button";
import { capitalizeFirst } from "@shared/lib/strings";
import { EMPTY } from "@shared/lib/utils";
import { IconPencil } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const getDescriptionOfProject = (description: string) => {
  if (description.length > EMPTY) {
    return description;
  }

  return "No description provided.";
};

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
          deleteRecord={async () => {
            await deleteMutation.mutateAsync(project.id);
          }}
          isDeleting={deleteMutation.isPending}
          key="delete"
          nameOfEntityInPlural={PROJECT_DEFINITION.names.plural}
          nameOfEntityInSingular={PROJECT_DEFINITION.names.singular}
          nameOfRecord={project.name}
          onSuccess={async () => {
            await navigate({ to: routeRegistry.projects.root.to });
          }}
        />,
      ]}
      subtitle={`Review this ${PROJECT_DEFINITION.names.singular}'s details.`}
      title={project.name}
    >
      <div className="flex flex-col gap-3">
        <Section title="Description">
          <p>{getDescriptionOfProject(project.description)}</p>
        </Section>
        <Section
          subtitle={`Explore the source ${ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE].names.plural} belonging to this ${PROJECT_DEFINITION.names.singular}.`}
          title={capitalizeFirst(ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE].names.plural)}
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
              Open {ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE].names.plural}
            </Button>
          </div>
        </Section>
      </div>
    </Page>
  );
};

export { DetailPageOfProject };
