import { createSchemaOfTextWithMaxGraphemes } from "@/shared/forms/schemas/schema-of-text-with-max-graphemes";

/** Standard notes validation shared by every editable domain entity. */
const createSchemaOfEntityNotes = (maxGraphemes: number) =>
  createSchemaOfTextWithMaxGraphemes({
    maxGraphemes,
    message: `Notes must be ${maxGraphemes} graphemes or fewer.`,
  });

export { createSchemaOfEntityNotes };
