import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { createAncestorsOfProject } from "@/shared/components/resources/ancestors-of-resource-hierarchy";
import { BreadcrumbsOfResource } from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfBreadcrumbsOfProject {
  current: string;
  project?: DtoOfProject;
}

const BreadcrumbsOfProject = ({ current, project }: PropsOfBreadcrumbsOfProject) => {
  const ancestors = createAncestorsOfProject(project);

  return <BreadcrumbsOfResource ancestors={ancestors} current={current} />;
};

export { BreadcrumbsOfProject };
export type { PropsOfBreadcrumbsOfProject };
