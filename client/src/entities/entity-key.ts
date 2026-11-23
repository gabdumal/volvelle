import { ENTITY_KEY } from "@/shared/api/generated";

type EntityKey = (typeof ENTITY_KEY)[keyof typeof ENTITY_KEY];

export { ENTITY_KEY };
export type { EntityKey };
