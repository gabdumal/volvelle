import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";
import type { AncestorOfResource } from "@/shared/components/resources/breadcrumbs-of-resource";

const createAncestorsOfProject = (project?: DtoOfProject): AncestorOfResource[] => {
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

  return ancestors;
};

const createAncestorsOfPrototype = (
  project: DtoOfProject,
  prototype?: DtoOfPrototype,
): AncestorOfResource[] => {
  const ancestors = createAncestorsOfProject(project);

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

  return ancestors;
};

const createAncestorsOfVariant = (
  project: DtoOfProject,
  prototype: DtoOfPrototype,
  variant?: Pick<DtoOfVariant, "id"> & { label: string },
): AncestorOfResource[] => {
  const ancestors = createAncestorsOfPrototype(project, prototype);

  if (variant) {
    ancestors.push({
      id: `variant-${variant.id}`,
      label: variant.label,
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

  return ancestors;
};

export { createAncestorsOfProject, createAncestorsOfPrototype, createAncestorsOfVariant };
