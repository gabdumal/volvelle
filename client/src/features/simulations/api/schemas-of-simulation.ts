import { z } from "zod";

import type {
  DtoOfLudiiAgentsForGame,
  DtoOfLudiiRegisteredAgent,
} from "@/shared/api/generated/simulations/commands";

const MINIMUM_LENGTH_OF_NON_EMPTY_STRING = 1;

const SCHEMA_OF_LUDII_REGISTERED_AGENT = z.object({
  className: z.string().nullable(),
  defaultLeniency: z.number().nullable(),
  defaultMaxIterationsPerMove: z.number().int().nullable(),
  defaultMaxSearchDepthPerMove: z.number().int().nullable(),
  defaultMaxSecondsPerMove: z.number().nullable(),
  error: z.string().nullable(),
  friendlyName: z.string().nullable(),
  registeredName: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  seedability: z.enum(["GUARANTEED", "NOT_GUARANTEED", "UNVERIFIED"]),
  seedabilityDetails: z.string(),
}) satisfies z.ZodType<DtoOfLudiiRegisteredAgent>;

const SCHEMA_OF_LUDII_AGENTS_FOR_GAME = z.object({
  countOfPlayers: z.number().int().positive(),
  gameRandomnessSeedability: z.enum(["GUARANTEED", "NOT_GUARANTEED", "UNVERIFIED"]),
  gameRandomnessSeedabilityDetails: z.string(),
  isAlternating: z.boolean(),
  isSimultaneous: z.boolean(),
  isStochastic: z.boolean(),
  javaVersion: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  nameOfGame: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  notes: z.array(z.string()),
  registeredAgents: z.array(SCHEMA_OF_LUDII_REGISTERED_AGENT),
  version: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
}) satisfies z.ZodType<DtoOfLudiiAgentsForGame>;

export { SCHEMA_OF_LUDII_AGENTS_FOR_GAME, SCHEMA_OF_LUDII_REGISTERED_AGENT };
