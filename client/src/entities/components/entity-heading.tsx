import type { ReactNode } from "react";

import type { EntityKey } from "@/entities/entity-key";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";

interface PropsOfEntityHeading<TKey extends EntityKey> {
  actions?: ReactNode;
  definition: DefinitionOfEntity<TKey>;
  subtitle?: string;
  title: string;
}

const EntityHeading = <TKey extends EntityKey>({
  actions,
  definition,
  subtitle,
  title,
}: PropsOfEntityHeading<TKey>) => {
  let actionsArePresent = false;

  if (typeof actions !== "undefined") {
    if (actions !== null) {
      actionsArePresent = true;
    }
  }

  return (
    <header className="mb-6 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{getNameOfEntity(definition)}</p>
        <h1 className="mt-1 heading-1">{title}</h1>
        {typeof subtitle === "undefined" ? null : (
          <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>
        )}
      </div>
      {actionsArePresent ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
};

export { EntityHeading };
export type { PropsOfEntityHeading };
