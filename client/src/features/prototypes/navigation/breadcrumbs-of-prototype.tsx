import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";

import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfBreadcrumbsOfPrototype {
  current: string;
  project: DtoOfProject;
  prototype?: DtoOfPrototype;
}

const BreadcrumbsOfPrototype = ({ current, project, prototype }: PropsOfBreadcrumbsOfPrototype) => {
  const ancestors: AncestorOfResource[] = [
    { id: "projects", label: "Projects", render: <Link to="/projects" /> },
    {
      id: `project-${project.id}`,
      label: project.name,
      render: <Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />,
    },
  ];

  if (prototype) {
    ancestors.push({
      id: `prototype-${prototype.id}`,
      label: prototype.name,
      render: (
        <Link
          params={{ idOfProject: project.id, idOfPrototype: prototype.id }}
          search={(previous) => previous}
          to="/projects/$idOfProject/prototypes/$idOfPrototype"
        />
      ),
    });
  }

  return <BreadcrumbsOfResource ancestors={ancestors} current={current} />;
};

export { BreadcrumbsOfPrototype };
export type { PropsOfBreadcrumbsOfPrototype };
