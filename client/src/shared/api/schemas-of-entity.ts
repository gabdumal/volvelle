import { z } from "zod";

const MINIMUM_LENGTH_OF_ENTITY_ID = 1;
const SCHEMA_OF_ENTITY_ID = z.string().min(MINIMUM_LENGTH_OF_ENTITY_ID);

export { SCHEMA_OF_ENTITY_ID };
