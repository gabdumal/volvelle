import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import {
  type ResourceAncestor,
  ResourceBreadcrumbs,
} from "@/shared/components/resources/resource-breadcrumbs";

interface PropsOfBreadcrumbsOfProject {
  current: string;
  project?: DtoOfProject;
}

const BreadcrumbsOfProject = ({ current, project }: PropsOfBreadcrumbsOfProject) => {
  const ancestors: ResourceAncestor[] = [
    { id: "projects", label: "Projects", render: <Link to="/projects" /> },
  ];

  if (project) {
    ancestors.push({
      id: `project-${project.id}`,
      label: project.name,
      render: <Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />,
    });
  }

  return <ResourceBreadcrumbs ancestors={ancestors} current={current} />;
};

export { BreadcrumbsOfProject };
export type { PropsOfBreadcrumbsOfProject };
