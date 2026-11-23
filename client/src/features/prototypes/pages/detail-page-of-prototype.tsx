import { IconPencil } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { DeleteEntityDialog } from "@/entities/components/delete-entity-dialog";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { getDescriptionOfEntity } from "@/entities/description-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { useDeleteMutationOfPrototype } from "@/features/prototypes/api/prototype.mutations";
import { Route as routeOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";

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
          definition={DEFINITION_OF_PROTOTYPE}
          deleteRecord={async () => {
            await deleteMutation.mutateAsync({
              idOfProject: prototype.idOfProject,
              idOfPrototype: prototype.id,
            });
          }}
          isDeleting={deleteMutation.isPending}
          key="delete-prototype"
          nameOfRecord={prototype.name}
          onSuccess={async () => {
            await navigate({
              params: { idOfProject: prototype.idOfProject },
              to: routeRegistry.projects.prototypes.root.to,
            });
          }}
        />,
      ]}
      subtitle={`Review this ${getNameOfEntity(DEFINITION_OF_PROTOTYPE)}'s details.`}
      title={prototype.name}
    >
      <div className="flex flex-col gap-3">
        <Section title="Description">
          <p>{getDescriptionOfEntity(prototype.description)}</p>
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
