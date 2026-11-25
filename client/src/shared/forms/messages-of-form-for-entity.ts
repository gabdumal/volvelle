import type { NamesOfEntity } from "@/shared/lib/entity";

import { toast } from "@/shared/components/ui/toast";
import { capitalizeFirst } from "@/shared/lib/strings";

type ModeOfFormForEntity = "create" | "edit";

interface PropsOfMessageOfFormForEntity {
  mode: ModeOfFormForEntity;
  namesOfEntity: NamesOfEntity;
}

interface PropsOfSuccessMessageOfFormForEntity extends PropsOfMessageOfFormForEntity {
  nameOfRecord: string;
}

interface PropsOfErrorMessageOfFormForEntity extends PropsOfMessageOfFormForEntity {
  description: string;
}

const ACTIONS_OF_FORM_FOR_ENTITY = {
  create: { infinitive: "create", past: "created" },
  edit: { infinitive: "update", past: "updated" },
} as const;

const addSuccessToastOfFormForEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfSuccessMessageOfFormForEntity): void => {
  const action = ACTIONS_OF_FORM_FOR_ENTITY[mode].past;

  toast.add({
    description: `“${nameOfRecord}” has been ${action} successfully.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}`,
    type: "success",
  });
};

const addErrorToastOfFormForEntity = ({
  description,
  mode,
  namesOfEntity,
}: PropsOfErrorMessageOfFormForEntity): void => {
  const action = ACTIONS_OF_FORM_FOR_ENTITY[mode].infinitive;

  toast.add({
    description,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action} failed`,
    type: "error",
  });
};

const addNavigationErrorToastOfFormForEntity = ({
  mode,
  nameOfRecord,
  namesOfEntity,
}: PropsOfSuccessMessageOfFormForEntity): void => {
  const action = ACTIONS_OF_FORM_FOR_ENTITY[mode].past;

  toast.add({
    description: `“${nameOfRecord}” has been ${action} successfully, but we couldn't open its page. You can open it later from the ${namesOfEntity.plural} list.`,
    title: `${capitalizeFirst(namesOfEntity.singular)} ${action}, but its page could not be opened`,
    type: "warning",
  });
};

export {
  addErrorToastOfFormForEntity,
  addNavigationErrorToastOfFormForEntity,
  addSuccessToastOfFormForEntity,
};
export type { ModeOfFormForEntity };
