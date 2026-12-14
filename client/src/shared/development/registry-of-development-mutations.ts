/**
 * Mutations submitted by entity forms that can surface submission errors in
 * LayoutOfFormOfEntity. Keep the IDs aligned with the corresponding mutation keys.
 */
const REGISTRY_OF_DEVELOPMENT_MUTATIONS = {
  "machine:update-trial-slot-preference": "Save simulation Trial-slot preference",
  "projects:create": "Create project",
  "projects:update": "Update project",
  "prototypes:create": "Create prototype",
  "prototypes:update": "Update prototype",
  "simulations:create": "Create simulation",
  "simulations:update-annotations": "Update simulation",
  "variants:create": "Create variant",
  "variants:update-annotations": "Update variant",
} as const;

type IdOfDevelopmentMutation = keyof typeof REGISTRY_OF_DEVELOPMENT_MUTATIONS;

const isIdOfDevelopmentMutation = (idOfMutation: string): idOfMutation is IdOfDevelopmentMutation =>
  Object.hasOwn(REGISTRY_OF_DEVELOPMENT_MUTATIONS, idOfMutation);

export type { IdOfDevelopmentMutation };
export { isIdOfDevelopmentMutation, REGISTRY_OF_DEVELOPMENT_MUTATIONS };
