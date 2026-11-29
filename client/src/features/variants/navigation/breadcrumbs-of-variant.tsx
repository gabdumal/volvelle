import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { labelOfVariant } from "@/features/variants/variant.utils";
import {
  type ResourceAncestor,
  ResourceBreadcrumbs,
} from "@/shared/components/resources/resource-breadcrumbs";

interface PropsOfBreadcrumbsOfVariant {
  current: string;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant?: DtoOfVariant;
}

const BreadcrumbsOfVariant = ({
  current,
  project,
  prototype,
  variant,
}: PropsOfBreadcrumbsOfVariant) => {
  const ancestors: ResourceAncestor[] = [
    { id: "projects", label: "Projects", render: <Link to="/projects" /> },
    {
      id: `project-${project.id}`,
      label: project.name,
      render: <Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />,
    },
    {
      id: `prototype-${prototype.id}`,
      label: prototype.name,
      render: (
        <Link
          params={{ idOfProject: project.id, idOfPrototype: prototype.id }}
          search={(previous) => ({ ...previous, tab: "variants" })}
          to="/projects/$idOfProject/prototypes/$idOfPrototype"
        />
      ),
    },
  ];

  if (variant) {
    ancestors.push({
      id: `variant-${variant.id}`,
      label: labelOfVariant(variant),
      render: (
        <Link
          params={{
            idOfProject: project.id,
            idOfPrototype: prototype.id,
            idOfVariant: variant.id,
          }}
          search={(previous) => ({ ...previous, tab: "variants" })}
          to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant"
        />
      ),
    });
  }

  return <ResourceBreadcrumbs ancestors={ancestors} current={current} />;
};

export { BreadcrumbsOfVariant };
export type { PropsOfBreadcrumbsOfVariant };
