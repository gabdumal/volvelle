import { IconFolderPlus } from "@tabler/icons-react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { Feedback } from "@/shared/components/feedback/feedback";

interface PropsOfEmptyStateForCollection {
  description?: string;
  headingLevel?: HeadingLevelOfSection;
  nameOfEntity: string;
}

const EmptyStateForCollection = ({
  description,
  headingLevel,
  nameOfEntity,
}: PropsOfEmptyStateForCollection) => (
  <Feedback
    assertive={false}
    border="simple"
    description={description}
    headingLevel={headingLevel ?? "h2"}
    icon={<IconFolderPlus />}
    title={`Create your first ${nameOfEntity}`}
    tone="primary"
  />
);

export { EmptyStateForCollection };
export type { PropsOfEmptyStateForCollection };
