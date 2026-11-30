import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfBreadcrumbsOfProject {
  current: string;
  project?: DtoOfProject;
}

const BreadcrumbsOfProject = ({ current, project }: PropsOfBreadcrumbsOfProject) => {
  const ancestors: AncestorOfResource[] = [
    { id: "projects", label: "Projects", render: <Link to="/projects" /> },
  ];

  if (project) {
    ancestors.push({
      id: `project-${project.id}`,
      label: project.name,
      render: <Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />,
    });
  }

  return <BreadcrumbsOfResource ancestors={ancestors} current={current} />;
};

export { BreadcrumbsOfProject };
export type { PropsOfBreadcrumbsOfProject };
