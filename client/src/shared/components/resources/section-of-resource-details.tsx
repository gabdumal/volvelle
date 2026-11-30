import { Section } from "@/shared/components/layout/section";
import {
  ItemOfListOfDescriptions,
  ListOfDescriptions,
} from "@/shared/components/resources/list-of-descriptions";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfResourceDetails {
  notes: string;
}

const SectionOfResourceDetails = ({ notes }: PropsOfSectionOfResourceDetails) => {
  const hasNotes = notes.trim().length > EMPTY;

  return (
    <Section title="Details">
      <ListOfDescriptions>
        <ItemOfListOfDescriptions term="Notes">
          {hasNotes ? (
            <p className="whitespace-pre-wrap">{notes}</p>
          ) : (
            <p className="text-muted-foreground">No notes have been added.</p>
          )}
        </ItemOfListOfDescriptions>
      </ListOfDescriptions>
    </Section>
  );
};

export { SectionOfResourceDetails };
export type { PropsOfSectionOfResourceDetails };
