import { IconPencil } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { DeleteEntityDialog } from "@/entities/components/delete-entity-dialog";
import { DetailPageOfEntity } from "@/entities/components/detail-page-of-entity";
import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { useDeleteMutationOfPrototype } from "@/features/prototypes/api/prototype.mutations";
import { Route as routeOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";

const DetailPageOfPrototype = () => {
  const prototype = routeOfPrototype.useLoaderData();
  const routeRegistry = useRouteRegistry();
  const navigate = useNavigate();
  const deleteMutation = useDeleteMutationOfPrototype();

  return (
    <DetailPageOfEntity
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
      entity={prototype}
      subtitle={`Review this ${getNameOfEntity(DEFINITION_OF_PROTOTYPE)}'s details.`}
    >
      <Section title="Ludeme source">
        <pre className="max-h-[65vh] overflow-auto rounded-xl bg-muted p-4 font-mono text-xs leading-relaxed wrap-break-word whitespace-pre-wrap">
          {prototype.ludeme}
        </pre>
      </Section>
    </DetailPageOfEntity>
  );
};

export { DetailPageOfPrototype };
