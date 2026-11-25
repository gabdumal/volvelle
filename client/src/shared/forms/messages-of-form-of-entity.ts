import type { NamesOfEntity } from "@/shared/lib/entity";

import { toast } from "@/shared/components/ui/toast";
import { capitalizeFirst } from "@/shared/lib/strings";

type ModeOfFormOfEntity = "create" | "edit";

interface PropsOfFormOfEntityMessage {
  mode: ModeOfFormOfEntity;
  namesOfEntity: NamesOfEntity;
}

interface PropsOfFormOfEntitySuccessMessage extends PropsOfFormOfEntityMessage {
  nameOfRecord: string;
}

interface PropsOfFormOfEntityErrorMessage extends PropsOfFormOfEntityMessage {
  description: string;
}

const ACTIONS_OF_FORM_OF_ENTITY = {
  create: { infinitive: "create", past: "created" },
  edit: { infinitive: "update", past: "updated" },
} as const;

const addSuccessToastOfFormOfEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfFormOfEntitySuccessMessage): void => {
  const action = ACTIONS_OF_FORM_OF_ENTITY[mode].past;

  toast.add({
    description: `“${nameOfRecord}” has been ${action} successfully.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}`,
    type: "success",
  });
};

const addErrorToastOfFormOfEntity = ({
  description,
  mode,
  namesOfEntity,
}: PropsOfFormOfEntityErrorMessage): void => {
  const action = ACTIONS_OF_FORM_OF_ENTITY[mode].infinitive;

  toast.add({
    description,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action} failed`,
    type: "error",
  });
};

const addNavigationErrorToastOfFormOfEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfFormOfEntitySuccessMessage): void => {
  const action = ACTIONS_OF_FORM_OF_ENTITY[mode].past;

  toast.add({
    description: `“${nameOfRecord}” has been ${action} successfully, but we couldn't open its page. You can open it later from the ${namesOfEntity.plural} list.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}, but its page could not be opened`,
    type: "warning",
  });
};

export {
  addErrorToastOfFormOfEntity,
  addNavigationErrorToastOfFormOfEntity,
  addSuccessToastOfFormOfEntity,
};
export type { ModeOfFormOfEntity };
