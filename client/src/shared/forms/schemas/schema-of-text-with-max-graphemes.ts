import { z } from "zod";

import { countGraphemes } from "@/shared/lib/strings";

interface OptionsOfSchemaOfTextWithMaxGraphemes {
  maxGraphemes: number;
  message: string;
  normalize?: (value: string) => string;
}

const createSchemaOfTextWithMaxGraphemes = ({
  maxGraphemes,
  message,
  normalize = (value) => value,
}: OptionsOfSchemaOfTextWithMaxGraphemes) =>
  z.string().refine((value) => countGraphemes(normalize(value)) <= maxGraphemes, message);

export { createSchemaOfTextWithMaxGraphemes };
export type { OptionsOfSchemaOfTextWithMaxGraphemes };
