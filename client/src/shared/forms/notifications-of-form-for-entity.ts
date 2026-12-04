import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  addErrorNotification,
  addSuccessNotification,
  addWarningNotification,
} from "@/shared/components/feedback/notifications/add-notification";
import { capitalizeFirst } from "@/shared/lib/strings";

type ModeOfFormForEntity = "create" | "edit";

interface PropsOfNotificationOfFormForEntity {
  mode: ModeOfFormForEntity;
  namesOfEntity: NamesOfEntity;
}

interface PropsOfSuccessNotificationOfFormForEntity extends PropsOfNotificationOfFormForEntity {
  nameOfRecord: string;
}

interface PropsOfErrorNotificationOfFormForEntity extends PropsOfNotificationOfFormForEntity {
  description: string;
}

const ACTIONS_OF_FORM_FOR_ENTITY = {
  create: { infinitive: "create", past: "created" },
  edit: { infinitive: "update", past: "updated" },
} as const;

const addSuccessNotificationOfFormForEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfSuccessNotificationOfFormForEntity): void => {
  const action = ACTIONS_OF_FORM_FOR_ENTITY[mode].past;

  addSuccessNotification({
    description: `“${nameOfRecord}” has been ${action} successfully.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}`,
  });
};

const addErrorNotificationOfFormForEntity = ({
  description,
  mode,
  namesOfEntity,
}: PropsOfErrorNotificationOfFormForEntity): void => {
  const action = ACTIONS_OF_FORM_FOR_ENTITY[mode].infinitive;

  addErrorNotification({
    description,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action} failed`,
  });
};

const addNavigationErrorNotificationOfFormForEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfSuccessNotificationOfFormForEntity): void => {
  const action = ACTIONS_OF_FORM_FOR_ENTITY[mode].past;

  addWarningNotification({
    description: `“${nameOfRecord}” has been ${action} successfully, but we couldn't open its page. You can open it later from the ${namesOfEntity.plural} list.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}, but its page could not be opened`,
  });
};

export {
  addErrorNotificationOfFormForEntity,
  addNavigationErrorNotificationOfFormForEntity,
  addSuccessNotificationOfFormForEntity,
};
export type { ModeOfFormForEntity };
