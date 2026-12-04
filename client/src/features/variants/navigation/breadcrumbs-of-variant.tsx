import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { createAncestorsOfVariant } from "@/shared/components/resources/ancestors-of-resource-hierarchy";
import { BreadcrumbsOfResource } from "@/shared/components/resources/breadcrumbs-of-resource";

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
  const ancestors = variant
    ? createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })
    : createAncestorsOfVariant(project, prototype);

  return <BreadcrumbsOfResource ancestors={ancestors} current={current} />;
};

export { BreadcrumbsOfVariant };
export type { PropsOfBreadcrumbsOfVariant };
