import { IconPencil, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";

import { Page } from "@/components/page/page";
import { Section } from "@/components/page/section";
import { ResultsNotLoaded } from "@/components/results/results-not-loaded";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { NotFoundPage } from "@/features/not-found";
import { useDeleteProjectMutation } from "@/features/projects/api/project-mutations";
import { useProjectQuery } from "@/features/projects/api/project-queries";
import { ProjectApiError } from "@/features/projects/api/projects";
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { capitalizeFirst } from "@/lib/capitalize";
import { emptyText } from "@/lib/definitions";

const pageTitle = capitalizeFirst(definitionsOfProject.entityNameInSingular);

const ViewProject = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const projectQuery = useProjectQuery(projectId);
  const deleteProjectMutation = useDeleteProjectMutation();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const handleRetry = () => {
    const toastDefinitions = {
      description: `An unexpected error occurred while loading the ${definitionsOfProject.entityNameInSingular}. Please try again.`,
      title: `Unable to load ${definitionsOfProject.entityNameInSingular}`,
      type: "error",
    };

    projectQuery.refetch().then(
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

  const handleDelete = () => {
    if (typeof projectId !== "string" || projectId.length === emptyText) {
      return;
    }

    deleteProjectMutation.mutate(projectId, {
      onError: (error: unknown) => {
        toast.add({
          description:
            error instanceof Error
              ? error.message
              : `An unexpected error occurred while deleting the ${definitionsOfProject.entityNameInSingular}. Please try again.`,
          title: `Unable to delete ${definitionsOfProject.entityNameInSingular}`,
          type: "error",
        });
      },
      onSuccess: () => {
        setIsDeleteDialogOpen(false);

        toast.add({
          description: `The ${definitionsOfProject.entityNameInSingular} has been deleted successfully.`,
          title: `${capitalizeFirst(definitionsOfProject.entityNameInSingular)} deleted`,
          type: "success",
        });

        Promise.resolve(navigate(`/${definitionsOfProject.routeName}`)).catch(
          () => {
            toast.add({
              description:
                "The project was deleted, but navigation failed. Please return to the project list.",
              title: "Navigation failed",
              type: "error",
            });
          },
        );
      },
    });
  };

  if (typeof projectId !== "string" || projectId.length === emptyText) {
    return <NotFoundPage />;
  }

  if (projectQuery.isPending) {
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

  if (projectQuery.isError) {
    const projectDoesNotExist =
      projectQuery.error instanceof ProjectApiError &&
      (projectQuery.error.code === "PROJECT_NOT_FOUND" ||
        projectQuery.error.code === "INVALID_PROJECT_ID");

    if (projectDoesNotExist) {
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
          entityNameInPlural={definitionsOfProject.entityNameInPlural}
          propsOfButton={{
            onClick: handleRetry,
          }}
        />
      </Page>
    );
  }

  const project = projectQuery.data;
  const description =
    project.description.length > emptyText
      ? project.description
      : "No description provided.";

  return (
    <Page
      propsOfHeader={{
        buttons: [
          <Button
            disabled
            key="edit-entity-button"
            size="sm"
            title={`${capitalizeFirst(definitionsOfProject.entityNameInSingular)} editing is not available yet.`}
            variant="outline"
          >
            <IconPencil />
            Edit
          </Button>,
          <AlertDialog
            key="delete-entity-button"
            onOpenChange={setIsDeleteDialogOpen}
            open={isDeleteDialogOpen}
          >
            <AlertDialogTrigger
              render={
                <Button size="sm" variant="destructive">
                  <IconTrash />
                  Delete
                </Button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete “{project.name}”?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will permanently delete this{" "}
                  {definitionsOfProject.entityNameInSingular}. This action
                  cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deleteProjectMutation.isPending}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={deleteProjectMutation.isPending}
                  onClick={handleDelete}
                  variant="destructive"
                >
                  <IconTrash />
                  {deleteProjectMutation.isPending ? "Deleting..." : "Delete"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>,
        ],
        propsOfHeadingSection: {
          title: project.name,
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
