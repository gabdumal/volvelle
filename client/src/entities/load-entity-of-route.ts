import { notFound } from "@tanstack/react-router";

import type { FileRouteTypes } from "@/routeTree.gen";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";

interface PropsOfLoadEntityOfRoute<TEntity> {
  definition: DefinitionOfEntity;
  isEntity: (value: unknown) => value is TEntity;
  isNotFoundError: (error: unknown) => boolean;
  load: () => Promise<unknown>;
  routeId: FileRouteTypes["id"];
}

const loadEntityOfRoute = async <TEntity>({
  definition,
  isEntity,
  isNotFoundError,
  load,
  routeId,
}: PropsOfLoadEntityOfRoute<TEntity>): Promise<TEntity> => {
  try {
    const entity = await load();

    if (!isEntity(entity)) {
      throw new Error(`The ${getNameOfEntity(definition)} response is incomplete or invalid.`);
    }

    return entity;
  } catch (error) {
    if (isNotFoundError(error)) {
      throw notFound({ routeId });
    }

    throw error;
  }
};

export { loadEntityOfRoute };
export type { PropsOfLoadEntityOfRoute };
