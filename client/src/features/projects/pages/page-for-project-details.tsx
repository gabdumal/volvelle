import type { PropsWithChildren } from "react";

import { Link, useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { useDeleteMutationOfProject } from "@/features/projects/data-access/mutations-of-project";
import { Page } from "@/shared/components/layout/page";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";

interface PropsOfPageForProjectDetails extends PropsWithChildren {
  ancestors: readonly AncestorOfResource[];
  project: DtoOfProject;
}

const PageForProjectDetails = ({ ancestors, children, project }: PropsOfPageForProjectDetails) => {
  const deleteMutation = useDeleteMutationOfProject();
  const navigate = useNavigate();

  const deleteRecord = async () => await deleteMutation.mutateAsync(project.id);
  const handleDeleteSuccess = async () => {
    await navigate({ to: "/projects" });
  };

  return (
    <Page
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
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={project.name} />}
      title={project.name}
      width="full"
    >
      <SectionOfResourceDetails notes={project.notes} />
      {children}
    </Page>
  );
};

export { PageForProjectDetails };
export type { PropsOfPageForProjectDetails };
