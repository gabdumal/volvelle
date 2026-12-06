import { useSuspenseQuery } from "@tanstack/react-query";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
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
  const refreshErrorOfProject = throwIfQueryHasError(
    queryOfProject,
    DEFINITION_OF_PROJECT.isNotFoundError,
  );
  const refreshErrorOfPrototype = throwIfQueryHasError(
    queryOfPrototype,
    DEFINITION_OF_PROTOTYPE.isNotFoundError,
  );
  const refreshErrorOfCatalogue = throwIfQueryHasError(
    queryOfCatalogue,
    DEFINITION_OF_VARIANT.isNotFoundError,
  );
  const refreshErrorOfContext =
    refreshErrorOfProject ?? refreshErrorOfPrototype ?? refreshErrorOfCatalogue;
  const { data: project } = queryOfProject;
  const { data: prototype } = queryOfPrototype;
  const { data: catalogue } = queryOfCatalogue;
  const variant = catalogue.variants.find((candidate) => candidate.id === idOfVariant);

  const retryContext = async (): Promise<void> => {
    await Promise.all([
      queryOfProject.refetch({ throwOnError: true }),
      queryOfPrototype.refetch({ throwOnError: true }),
      queryOfCatalogue.refetch({ throwOnError: true }),
    ]);
  };

  return { project, prototype, refreshErrorOfContext, retryContext, variant };
};

export { useVariantRouteContext };
