import { ItemDescription } from "@/shared/components/ui/item";
import { EMPTY } from "@/shared/lib/utils";

const FALLBACK_OF_EMPTY_ENTITY_NOTES = "No notes provided.";

type EntityNotesVariant = "cell" | "mobile";

interface PropsOfEntityNotes {
  notes: string;
  variant: EntityNotesVariant;
}

const EntityNotes = ({ notes, variant }: PropsOfEntityNotes) => {
  const content = notes.length > EMPTY ? notes : FALLBACK_OF_EMPTY_ENTITY_NOTES;

  if (variant === "mobile") {
    return <ItemDescription>{content}</ItemDescription>;
  }

  return <span className="block max-w-176 truncate text-muted-foreground">{content}</span>;
};

export { EntityNotes };
export type { EntityNotesVariant, PropsOfEntityNotes };
