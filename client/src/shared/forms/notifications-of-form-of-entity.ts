import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  addSuccessNotification,
  addWarningNotification,
} from "@/shared/components/feedback/notifications/add-notification";
import { capitalizeFirst } from "@/shared/lib/strings";

type ModeOfFormOfEntity = "create" | "edit";

interface PropsOfSuccessNotificationOfFormOfEntity {
  mode: ModeOfFormOfEntity;
  nameOfRecord: string;
  namesOfEntity: NamesOfEntity;
}

const PAST_ACTIONS_OF_FORM_OF_ENTITY = {
  create: "created",
  edit: "updated",
} as const;

const addSuccessNotificationOfFormOfEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfSuccessNotificationOfFormOfEntity): void => {
  const action = PAST_ACTIONS_OF_FORM_OF_ENTITY[mode];

  addSuccessNotification({
    description: `“${nameOfRecord}” has been ${action} successfully.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}`,
  });
};

const addNavigationErrorNotificationOfFormOfEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfSuccessNotificationOfFormOfEntity): void => {
  const action = PAST_ACTIONS_OF_FORM_OF_ENTITY[mode];

  addWarningNotification({
    description: `“${nameOfRecord}” has been ${action} successfully, but we couldn't open its page. You can open it later from the ${namesOfEntity.plural} list.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}, but its page could not be opened`,
  });
};

export { addNavigationErrorNotificationOfFormOfEntity, addSuccessNotificationOfFormOfEntity };
export type { ModeOfFormOfEntity };
