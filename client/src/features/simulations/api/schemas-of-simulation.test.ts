import { describe, expect, it } from "vite-plus/test";

import {
  SCHEMA_OF_LUDII_AGENTS_FOR_GAME,
  SCHEMA_OF_LUDII_REGISTERED_AGENT,
} from "@/features/simulations/api/schemas-of-simulation";

const validAgent = {
  className: "utils.RandomAI",
  defaultLeniency: 0,
  defaultMaxIterationsPerMove: 100,
  defaultMaxSearchDepthPerMove: 4,
  defaultMaxSecondsPerMove: 1,
  error: null,
  friendlyName: "Random",
  registeredName: "Random",
  seedability: "NOT_GUARANTEED",
  seedabilityDetails: "Uses a non-seedable random source.",
} as const;

describe("Ludii agent discovery response schemas", () => {
  it("accepts nullable agent configuration defaults and seedability metadata", () => {
    expect(SCHEMA_OF_LUDII_REGISTERED_AGENT.safeParse(validAgent).success).toBe(true);
    expect(
      SCHEMA_OF_LUDII_REGISTERED_AGENT.safeParse({
        ...validAgent,
        defaultLeniency: null,
        defaultMaxIterationsPerMove: null,
        defaultMaxSearchDepthPerMove: null,
        defaultMaxSecondsPerMove: null,
      }).success,
    ).toBe(true);
  });

  it("rejects malformed or unclassified agent metadata", () => {
    expect(
      SCHEMA_OF_LUDII_REGISTERED_AGENT.safeParse({ ...validAgent, seedability: "MAYBE" }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_LUDII_REGISTERED_AGENT.safeParse({ ...validAgent, registeredName: "" }).success,
    ).toBe(false);
  });

  it("validates the complete game-filtered discovery response", () => {
    const response = {
      countOfPlayers: 2,
      gameRandomnessSeedability: "GUARANTEED",
      gameRandomnessSeedabilityDetails: "Ludii context RNG can be seeded.",
      isAlternating: true,
      isSimultaneous: false,
      isStochastic: false,
      javaVersion: "25.0.5",
      nameOfGame: "Tic-Tac-Toe",
      notes: ["Registry names are the persisted identifiers."],
      registeredAgents: [validAgent],
      version: "1.3.14",
    } as const;

    expect(SCHEMA_OF_LUDII_AGENTS_FOR_GAME.safeParse(response).success).toBe(true);
    expect(
      SCHEMA_OF_LUDII_AGENTS_FOR_GAME.safeParse({ ...response, countOfPlayers: 0 }).success,
    ).toBe(false);
  });
});
