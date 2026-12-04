import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { createAncestorsOfPrototype } from "@/shared/components/resources/ancestors-of-resource-hierarchy";
import { BreadcrumbsOfResource } from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfBreadcrumbsOfPrototype {
  current: string;
  project: DtoOfProject;
  prototype?: DtoOfPrototype;
}

const BreadcrumbsOfPrototype = ({ current, project, prototype }: PropsOfBreadcrumbsOfPrototype) => {
  const ancestors = createAncestorsOfPrototype(project, prototype);

  return <BreadcrumbsOfResource ancestors={ancestors} current={current} />;
};

export { BreadcrumbsOfPrototype };
export type { PropsOfBreadcrumbsOfPrototype };
