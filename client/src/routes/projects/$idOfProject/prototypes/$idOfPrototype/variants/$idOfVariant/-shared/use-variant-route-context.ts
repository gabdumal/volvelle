import { useSuspenseQuery } from "@tanstack/react-query";

import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";

interface PropsOfUseVariantRouteContext {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

/** Composes the project/prototype/variant context required by nested variant routes. */
const useVariantRouteContext = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: PropsOfUseVariantRouteContext) => {
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );
  const { data: catalogue } = useSuspenseQuery(queriesOfVariant.catalogue(idOfPrototype));
  const variant = catalogue.variants.find((candidate) => candidate.id === idOfVariant);

  return { project, prototype, variant };
};

export { useVariantRouteContext };
