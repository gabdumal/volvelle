import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  addSuccessNotification,
  addWarningNotification,
} from "@/shared/components/feedback/notifications/add-notification";
import { capitalizeFirst } from "@/shared/lib/strings";

type ModeOfFormForEntity = "create" | "edit";

interface PropsOfSuccessNotificationOfFormForEntity {
  mode: ModeOfFormForEntity;
  nameOfRecord: string;
  namesOfEntity: NamesOfEntity;
}

const PAST_ACTIONS_OF_FORM_FOR_ENTITY = {
  create: "created",
  edit: "updated",
} as const;

const addSuccessNotificationOfFormForEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfSuccessNotificationOfFormForEntity): void => {
  const action = PAST_ACTIONS_OF_FORM_FOR_ENTITY[mode];

  addSuccessNotification({
    description: `“${nameOfRecord}” has been ${action} successfully.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}`,
  });
};

const addNavigationErrorNotificationOfFormForEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfSuccessNotificationOfFormForEntity): void => {
  const action = PAST_ACTIONS_OF_FORM_FOR_ENTITY[mode];

  addWarningNotification({
    description: `“${nameOfRecord}” has been ${action} successfully, but we couldn't open its page. You can open it later from the ${namesOfEntity.plural} list.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}, but its page could not be opened`,
  });
};

export { addNavigationErrorNotificationOfFormForEntity, addSuccessNotificationOfFormForEntity };
export type { ModeOfFormForEntity };
