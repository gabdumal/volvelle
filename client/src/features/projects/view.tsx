import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";

import { DeleteEntityDialog } from "@/components/entity/delete-entity-dialog";
import { Page } from "@/components/page/page";
import { Section } from "@/components/page/section";
import { ResultsNotLoaded } from "@/components/results/results-not-loaded";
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
  const entityDefinitions = definitionsOfProject;
  const pageTitle = capitalizeFirst(entityDefinitions.entityNameInSingular);

  const { projectId: entityId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const entityQuery = useProjectQuery(entityId);
  const deleteEntityMutation = useDeleteProjectMutation();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const handleRetry = () => {
    const toastDefinitions = {
      description: `An unexpected error occurred while loading the ${entityDefinitions.entityNameInSingular}. Please try again.`,
      title: `Unable to load ${entityDefinitions.entityNameInSingular}`,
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

  if (typeof entityId !== "string" || entityId.length === emptyText) {
    return <NotFoundPage />;
  }

  if (entityQuery.isPending) {
    return (
      <Page
        propsOfHeader={{
          propsOfHeadingSection: {
            title: pageTitle,
          },
        }}
      >
        <div className="pt-3">
          <Skeleton className="h-24 w-full" />
        </div>
      </Page>
    );
  }

  if (entityQuery.isError) {
    const entityDoesNotExist =
      entityQuery.error instanceof ProjectApiError &&
      (entityQuery.error.code === "PROJECT_NOT_FOUND" ||
        entityQuery.error.code === "INVALID_PROJECT_ID");

    if (entityDoesNotExist) {
      return <NotFoundPage />;
    }

    return (
      <Page
        propsOfHeader={{
          propsOfHeadingSection: {
            title: pageTitle,
          },
        }}
      >
        <ResultsNotLoaded
          entityNameInPlural={entityDefinitions.entityNameInPlural}
          propsOfButton={{
            onClick: handleRetry,
          }}
        />
      </Page>
    );
  }

  const entity = entityQuery.data;
  const description =
    entity.description.length > emptyText
      ? entity.description
      : "No description provided.";

  return (
    <Page
      propsOfHeader={{
        buttons: [
          <Button
            disabled
            key={`edit-${entityDefinitions.routeName}-button`}
            size="sm"
            title={`${capitalizeFirst(entityDefinitions.entityNameInSingular)} editing is not available yet.`}
            variant="outline"
          >
            <IconPencil />
            Edit
          </Button>,
          <DeleteEntityDialog
            deleteProjectMutation={deleteEntityMutation}
            domainDefinitions={entityDefinitions}
            entityId={entityId}
            entityName={entity.name}
            isDeleteDialogOpen={isDeleteDialogOpen}
            key={`delete-${entityDefinitions.routeName}-button`}
            navigate={navigate}
            setIsDeleteDialogOpen={setIsDeleteDialogOpen}
          />,
        ],
        propsOfHeadingSection: {
          title: entity.name,
        },
      }}
    >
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
    </Page>
  );
};

export { ViewProject };
