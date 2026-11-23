import type { EntityKey } from "@/entities/entity-key";

interface EntityOfDetails<TKey extends EntityKey = EntityKey> {
  description: string;
  id: string;
  kind: TKey;
  name: string;
}

const isEntityOfDetails = <TKey extends EntityKey>(
  value: unknown,
  entityKey: TKey,
): value is EntityOfDetails<TKey> => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  if (!("id" in value) || typeof value.id !== "string") {
    return false;
  }

  if (!("name" in value) || typeof value.name !== "string") {
    return false;
  }

  if (!("description" in value) || typeof value.description !== "string") {
    return false;
  }

  return "kind" in value && value.kind === entityKey;
};

export { isEntityOfDetails };
export type { EntityOfDetails };
