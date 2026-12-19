import type { PropsWithChildren, ReactNode } from "react";

import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfDetailsOfResource extends PropsWithChildren {
  actions?: ReactNode;
  notes?: string;
}

const SectionOfDetailsOfResource = ({
  actions,
  children,
  notes,
}: PropsOfSectionOfDetailsOfResource) => {
  const hasNotes = typeof notes !== "undefined";
  const hasNoteContent = (notes?.trim().length ?? EMPTY) > EMPTY;

  return (
    <Section pills={actions} title="Details">
      <ListOfDescriptionEntries>
        {hasNotes ? (
          <EntryOfDescriptionList term="Notes">
            {hasNoteContent ? (
              <p className="whitespace-pre-wrap">{notes}</p>
            ) : (
              <p className="text-muted-foreground">No notes have been added.</p>
            )}
          </EntryOfDescriptionList>
        ) : null}
        {children}
      </ListOfDescriptionEntries>
    </Section>
  );
};

export { SectionOfDetailsOfResource };
export type { PropsOfSectionOfDetailsOfResource };
