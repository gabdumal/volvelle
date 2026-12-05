import { useSuspenseQuery } from "@tanstack/react-query";

import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";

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
  const queryOfProject = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const queryOfPrototype = useSuspenseQuery(queriesOfPrototype.detail(idOfProject, idOfPrototype));
  const queryOfCatalogue = useSuspenseQuery(queriesOfVariant.catalogue(idOfPrototype));
  throwIfQueryHasError(queryOfProject);
  throwIfQueryHasError(queryOfPrototype);
  throwIfQueryHasError(queryOfCatalogue);
  const { data: project } = queryOfProject;
  const { data: prototype } = queryOfPrototype;
  const { data: catalogue } = queryOfCatalogue;
  const variant = catalogue.variants.find((candidate) => candidate.id === idOfVariant);

  return { project, prototype, variant };
};

export { useVariantRouteContext };
