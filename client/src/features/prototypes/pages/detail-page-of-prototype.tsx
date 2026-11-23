import { useRouteRegistry } from "@app/router/route-registry-context";
import { DeleteEntityDialog } from "@entities/components/delete-entity-dialog";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { useDeleteMutationOfPrototype } from "@features/prototypes/api/prototype.mutations";
import { Route as routeOfPrototype } from "@routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { Page } from "@shared/components/layout/page";
import { Section } from "@shared/components/layout/section";
import { Button } from "@shared/components/ui/button";
import { EMPTY } from "@shared/lib/utils";
import { IconPencil } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";

const getDescriptionOfPrototype = (description: string) => {
  if (description.length > EMPTY) {
    return description;
  }

  return "No description provided.";
};

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const DetailPageOfPrototype = () => {
  const { prototype } = routeOfPrototype.useRouteContext();
  const routeRegistry = useRouteRegistry();
  const navigate = useNavigate();
  const deleteMutation = useDeleteMutationOfPrototype();

  return (
    <Page
      actions={[
        <Button
          key="edit-prototype"
          nativeButton={false}
          render={
            <Link
              params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
              to={routeRegistry.projects.prototypes.edit.to}
            />
          }
          size="sm"
          variant="outline"
        >
          <IconPencil />
          Edit
        </Button>,
        <DeleteEntityDialog
          deleteRecord={async () => {
            await deleteMutation.mutateAsync({
              idOfProject: prototype.idOfProject,
              idOfPrototype: prototype.id,
            });
          }}
          isDeleting={deleteMutation.isPending}
          key="delete-prototype"
          nameOfEntityInPlural={PROTOTYPE_DEFINITION.names.plural}
          nameOfEntityInSingular={PROTOTYPE_DEFINITION.names.singular}
          nameOfRecord={prototype.name}
          onSuccess={async () => {
            await navigate({
              params: { idOfProject: prototype.idOfProject },
              to: routeRegistry.projects.prototypes.root.to,
            });
          }}
        />,
      ]}
      subtitle={`Review this ${PROTOTYPE_DEFINITION.names.singular}'s details.`}
      title={prototype.name}
    >
      <div className="flex flex-col gap-3">
        <Section title="Description">
          <p>{getDescriptionOfPrototype(prototype.description)}</p>
        </Section>
        <Section title="Ludeme source">
          <pre className="max-h-[65vh] overflow-auto rounded-xl bg-muted p-4 font-mono text-xs leading-relaxed wrap-break-word whitespace-pre-wrap">
            {prototype.ludeme}
          </pre>
        </Section>
      </div>
    </Page>
  );
};

export { DetailPageOfPrototype };
