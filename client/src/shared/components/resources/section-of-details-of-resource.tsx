import type { PropsWithChildren, ReactNode } from "react";

import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfDetailsOfResource extends PropsWithChildren {
  actions?: ReactNode;
  notes: string;
}

const SectionOfDetailsOfResource = ({
  actions,
  children,
  notes,
}: PropsOfSectionOfDetailsOfResource) => {
  const hasNotes = notes.trim().length > EMPTY;

  return (
    <Section pills={actions} title="Details">
      <ListOfDescriptionEntries>
        <EntryOfDescriptionList term="Notes">
          {hasNotes ? (
            <p className="whitespace-pre-wrap">{notes}</p>
          ) : (
            <p className="text-muted-foreground">No notes have been added.</p>
          )}
        </EntryOfDescriptionList>
        {children}
      </ListOfDescriptionEntries>
    </Section>
  );
};

export { SectionOfDetailsOfResource };
export type { PropsOfSectionOfDetailsOfResource };
