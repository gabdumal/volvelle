import type {
  DtoOfCatalogueOfVariants,
  DtoOfVariant,
} from "@/shared/api/generated/variants/commands";

import { IDS_OF_DEVELOPMENT_FIXTURES } from "@/shared/development/ids-of-development-fixtures";

const VARIANT = {
  fingerprint: "development:adugo-default",
  id: IDS_OF_DEVELOPMENT_FIXTURES.variant,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  isActive: true,
  metadataOfGame: {
    countOfBoardSites: null,
    countOfPlayers: 2,
    name: "Adugo",
  },
  name: "Capture all dogs",
  notes: "Default end condition: capture all opposing dogs.",
  optionsInEffect: ["End Rules: Capture all the dogs"],
  origins: [{ kind: "defaultGame" }, { indexOfCombination: 0, kind: "cartesianCombination" }],
  primaryOrigin: { kind: "defaultGame" },
} satisfies DtoOfVariant;

const ALTERNATIVE_VARIANT = {
  ...VARIANT,
  fingerprint: "development:adugo-alternative",
  id: IDS_OF_DEVELOPMENT_FIXTURES.variantAlternative,
  isActive: false,
  name: "Capture five dogs",
  notes: "Alternative end condition: capture at least five dogs.",
  optionsInEffect: ["End Rules: Capture at least five dogs"],
  origins: [{ indexOfCombination: 1, kind: "cartesianCombination" }],
  primaryOrigin: { indexOfCombination: 1, kind: "cartesianCombination" },
} satisfies DtoOfVariant;

const CATALOGUE_OF_VARIANTS = {
  countOfCandidates: 2,
  countOfFailedCandidates: 0,
  countOfSuccessfulCandidates: 2,
  diagnostics: [],
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  variants: [VARIANT, ALTERNATIVE_VARIANT],
} satisfies DtoOfCatalogueOfVariants;

// Defensive UI fixture: a failed generation result, not a persisted production prototype.
const EMPTY_CATALOGUE_OF_VARIANTS = {
  countOfCandidates: 1,
  countOfFailedCandidates: 1,
  countOfSuccessfulCandidates: 0,
  diagnostics: [
    {
      code: "GAME_COMPILATION_FAILED",
      details: null,
      message: "Ludii could not compile the requested configuration.",
      optionsOfRequest: [],
      origins: [{ kind: "defaultGame" }],
      severity: "error",
    },
  ],
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  variants: [],
} satisfies DtoOfCatalogueOfVariants;

export { ALTERNATIVE_VARIANT, CATALOGUE_OF_VARIANTS, EMPTY_CATALOGUE_OF_VARIANTS, VARIANT };
