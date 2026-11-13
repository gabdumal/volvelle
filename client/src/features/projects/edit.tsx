import { useParams } from "react-router";

import { NotLoadedEntity } from "@/components/entity/not-loaded-entity";
import { Page } from "@/components/page/page";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { NotFoundPage } from "@/features/not-found";
import { useProjectQuery } from "@/features/projects/api/project-queries";
import { ProjectApiError } from "@/features/projects/api/projects";
import { EditProjectForm } from "@/features/projects/components/edit-project-form";
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { capitalizeFirst } from "@/lib/capitalize";
import { emptyText } from "@/lib/definitions";

const EditProject = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const projectQuery = useProjectQuery(projectId);

  const handleRetry = () => {
    const toastDefinitions = {
      description: `An unexpected error occurred while loading the ${definitionsOfProject.entity.name.singular}. Please try again.`,
      title: `Unable to load ${definitionsOfProject.entity.name.singular}`,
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

  let pageTitle = `Edit ${capitalizeFirst(definitionsOfProject.entity.name.singular)}`;
  let renderedComponent = null;

  if (typeof projectId !== "string" || projectId.length === emptyText) {
    renderedComponent = <NotFoundPage />;
  } else if (projectQuery.isPending) {
    renderedComponent = <Skeleton className="h-24" />;
  } else if (projectQuery.isError) {
    const projectDoesNotExist =
      projectQuery.error instanceof ProjectApiError &&
      (projectQuery.error.code === "PROJECT_NOT_FOUND" ||
        projectQuery.error.code === "INVALID_PROJECT_ID");

    if (projectDoesNotExist) {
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
  } else if (projectQuery.isSuccess) {
    const project = projectQuery.data;
    pageTitle = `Edit ${project.name}`;
    renderedComponent = <EditProjectForm key={project.id} project={project} />;
  }

  return (
    <Page
      propsOfHeader={{
        propsOfHeadingSection: {
          title: pageTitle,
        },
      }}
    >
      {renderedComponent}
    </Page>
  );
};

export { EditProject };
