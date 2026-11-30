import { ItemDescription } from "@/shared/components/ui/item";
import { EMPTY } from "@/shared/lib/utils";

const FALLBACK_OF_EMPTY_ENTITY_NOTES = "No notes provided.";

type NotesOfEntityVariant = "cell" | "mobile";

interface PropsOfNotesOfEntity {
  notes: string;
  variant: NotesOfEntityVariant;
}

const NotesOfEntity = ({ notes, variant }: PropsOfNotesOfEntity) => {
  const content = notes.length > EMPTY ? notes : FALLBACK_OF_EMPTY_ENTITY_NOTES;

  if (variant === "mobile") {
    return <ItemDescription>{content}</ItemDescription>;
  }

  return <span className="block max-w-176 truncate text-muted-foreground">{content}</span>;
};

export { NotesOfEntity };
export type { NotesOfEntityVariant, PropsOfNotesOfEntity };
