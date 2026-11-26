import { Section } from "@/shared/components/layout/section";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfNotesSection {
  notes: string;
}

const NotesSection = ({ notes }: PropsOfNotesSection) => {
  if (notes.trim().length === EMPTY) {
    return null;
  }

  return (
    <Section title="Notes">
      <p className="text-sm whitespace-pre-wrap text-muted-foreground">{notes}</p>
    </Section>
  );
};

export { NotesSection };
