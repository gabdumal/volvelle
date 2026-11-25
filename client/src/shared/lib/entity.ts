interface NamesOfEntity {
  indefiniteArticle: "a" | "an";
  plural: string;
  singular: string;
}

interface DefinitionOfEntity {
  isLoadError: (error: unknown) => boolean;
  isNotFoundError: (error: unknown) => boolean;
  names: NamesOfEntity;
}

type ClassificationOfEntityLoadError = "load-error" | "not-found" | "unexpected";

const classifyErrorOfEntityLoad = (
  definitionOfEntity: DefinitionOfEntity,
  error: unknown,
): ClassificationOfEntityLoadError => {
  if (definitionOfEntity.isNotFoundError(error)) {
    return "not-found";
  }

  if (definitionOfEntity.isLoadError(error)) {
    return "load-error";
  }

  return "unexpected";
};

export { classifyErrorOfEntityLoad };
export type { ClassificationOfEntityLoadError, DefinitionOfEntity, NamesOfEntity };
