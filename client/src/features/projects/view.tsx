import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { DeleteEntityDialog } from "@/components/entity/delete-entity-dialog";
import { NotLoadedEntity } from "@/components/entity/not-loaded-entity";
import { Page } from "@/components/page/page";
import { Section } from "@/components/page/section";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { NotFoundPage } from "@/features/not-found";
import { capitalizeFirst } from "@/lib/capitalize";
import { emptyText } from "@/lib/definitions";

import { useDeleteProjectMutation } from "./api/project-mutations";
import { useProjectQuery } from "./api/project-queries";
import { ProjectApiError } from "./api/projects";
import { definitionsOfProject } from "./lib/definitions";

const ViewProject = () => {
  const { projectId: entityId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const entityQuery = useProjectQuery(entityId);
  const deleteEntityMutation = useDeleteProjectMutation();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const handleRetry = () => {
    const toastDefinitions = {
      description: `An unexpected error occurred while loading the ${definitionsOfProject.entity.name.singular}. Please try again.`,
      title: `Unable to load ${definitionsOfProject.entity.name.singular}`,
      type: "error",
    };

    entityQuery.refetch().then(
      (result) => {
        if (result.isError) {
          if (result.error instanceof Error) {
            toastDefinitions.description = result.error.message;
          }
          toast.add(toastDefinitions);
        }
      },
      () => {
        toast.add(toastDefinitions);
      },
    );
  };

  let pageTitle = capitalizeFirst(definitionsOfProject.entity.name.singular);
  let buttons = null;
  let renderedComponent = null;

  if (typeof entityId !== "string" || entityId.length === emptyText) {
    renderedComponent = <NotFoundPage />;
  } else if (entityQuery.isPending) {
    renderedComponent = <Skeleton className="h-24" />;
  } else if (entityQuery.isError) {
    const entityDoesNotExist =
      entityQuery.error instanceof ProjectApiError &&
      (entityQuery.error.code === "PROJECT_NOT_FOUND" ||
        entityQuery.error.code === "INVALID_PROJECT_ID");
    if (entityDoesNotExist) {
      renderedComponent = <NotFoundPage />;
    } else {
      renderedComponent = (
        <NotLoadedEntity
          itemNameInSingular={definitionsOfProject.entity.name.singular}
          propsOfButton={{
            onClick: handleRetry,
          }}
        />
      );
    }
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  } else if (entityQuery.isSuccess) {
    const entity = entityQuery.data;
    const description =
      entity.description.length > emptyText
        ? entity.description
        : "No description provided.";
    pageTitle = entity.name;
    buttons = [
      <Button
        key={`edit-${definitionsOfProject.routeName}-button`}
        nativeButton={false}
        render={
          <Link to={`/${definitionsOfProject.routeName}/${entityId}/edit`} />
        }
        size="sm"
        variant="outline"
      >
        <IconPencil />
        Edit
      </Button>,
      <DeleteEntityDialog
        definitionsOfDomain={definitionsOfProject}
        deleteProjectMutation={deleteEntityMutation}
        entityId={entityId}
        entityName={entity.name}
        isDeleteDialogOpen={isDeleteDialogOpen}
        key={`delete-${definitionsOfProject.routeName}-button`}
        navigate={navigate}
        setIsDeleteDialogOpen={setIsDeleteDialogOpen}
      />,
    ];
    renderedComponent = (
      <Section
        propsOfHeader={{
          propsOfHeadingSection: {
            level: "h2",
            title: "Description",
          },
        }}
      >
        <p>{description}</p>
      </Section>
    );
  }

  return (
    <Page
      propsOfHeader={{
        buttons: [buttons],
        propsOfHeadingSection: {
          title: pageTitle,
        },
      }}
    >
      {renderedComponent}
    </Page>
  );
};

export { ViewProject };
