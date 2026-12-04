import type { PropsWithChildren } from "react";

import { Link, useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useDeleteMutationOfProject } from "@/features/projects/api/mutations-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { BreadcrumbsOfProject } from "@/features/projects/navigation/breadcrumbs-of-project";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import { PageForResourceDetails } from "@/shared/components/resources/page-for-resource-details";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";

interface PropsOfPageForProjectDetails extends PropsWithChildren {
  project: DtoOfProject;
}

const PageForProjectDetails = ({ children, project }: PropsOfPageForProjectDetails) => {
  const deleteMutation = useDeleteMutationOfProject();
  const navigate = useNavigate();

  const deleteRecord = async () => await deleteMutation.mutateAsync(project.id);
  const handleDeleteSuccess = async () => {
    await navigate({ to: "/projects" });
  };

  return (
    <PageForResourceDetails
      actions={
        <ActionsForResourceDetail
          deleteRecord={deleteRecord}
          editLink={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject/edit" />}
          isDeleting={deleteMutation.isPending}
          nameOfRecord={project.name}
          namesOfEntity={DEFINITION_OF_PROJECT.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfProject current={project.name} />}
      title={project.name}
    >
      <SectionOfResourceDetails notes={project.notes} />
      {children}
    </PageForResourceDetails>
  );
};

export { PageForProjectDetails };
export type { PropsOfPageForProjectDetails };
