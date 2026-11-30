import { Section } from "@/shared/components/layout/section";
import {
  DescriptionList,
  DescriptionListItem,
} from "@/shared/components/resources/description-list";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfResourceDetailsSection {
  notes: string;
}

const ResourceDetailsSection = ({ notes }: PropsOfResourceDetailsSection) => {
  const hasNotes = notes.trim().length > EMPTY;

  return (
    <Section title="Details">
      <DescriptionList>
        <DescriptionListItem term="Notes">
          {hasNotes ? (
            <p className="whitespace-pre-wrap">{notes}</p>
          ) : (
            <p className="text-muted-foreground">No notes have been added.</p>
          )}
        </DescriptionListItem>
      </DescriptionList>
    </Section>
  );
};

export { ResourceDetailsSection };
export type { PropsOfResourceDetailsSection };
