import { IconZoomCancel } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { Feedback, type PropsOfFeedback } from "@/shared/components/feedback/feedback";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { ScreenReaderAnnouncement } from "@/shared/components/screen-reader-announcement";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfStateOfMissingEntity extends Pick<PropsOfFeedback, "headingLevel"> {
  namesOfEntity: NamesOfEntity;
  returnToParent: PropsOfReturnToParentAction;
}

const StateOfMissingEntity = ({
  headingLevel = "h2",
  namesOfEntity,
  returnToParent,
}: PropsOfStateOfMissingEntity) => {
  const title = `${capitalizeFirst(namesOfEntity.singular)} not found`;
  const description = `The requested ${namesOfEntity.singular} does not exist or may have been deleted.`;

  return (
    <div className="flex w-full">
      <ScreenReaderAnnouncement>
        {title}. {description}
      </ScreenReaderAnnouncement>

      <Feedback
        assertive={false}
        border="simple"
        description={description}
        headingLevel={headingLevel}
        icon={<IconZoomCancel aria-hidden="true" />}
        title={title}
        tone="destructive"
      >
        <ContainerOfPills>
          <ReturnToParentAction {...returnToParent} />
        </ContainerOfPills>
      </Feedback>
    </div>
  );
};

export { StateOfMissingEntity };
export type { PropsOfStateOfMissingEntity };
