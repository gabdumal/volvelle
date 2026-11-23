import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";
import { capitalizeFirst } from "@/shared/lib/strings";

type ModeOfFormOfEntity = "create" | "edit";

interface PropsOfMessageOfFormOfEntity {
  definition: DefinitionOfEntity;
  mode: ModeOfFormOfEntity;
}

interface PropsOfSuccessToastOfFormOfEntity extends PropsOfMessageOfFormOfEntity {
  nameOfRecord: string;
}

interface PropsOfErrorToastOfFormOfEntity extends PropsOfMessageOfFormOfEntity {
  error: unknown;
}

const ACTIONS_OF_FORM_OF_ENTITY = {
  create: {
    infinitive: "create",
    past: "created",
  },
  edit: {
    infinitive: "update",
    past: "updated",
  },
} as const;

const addSuccessToastOfFormOfEntity = ({
  definition,
  mode,
  nameOfRecord,
}: PropsOfSuccessToastOfFormOfEntity): void => {
  const action = ACTIONS_OF_FORM_OF_ENTITY[mode].past;

  toast.add({
    description: `“${nameOfRecord}” has been ${action} successfully.`,
    title: `${capitalizeFirst(getNameOfEntity(definition))} ${action}`,
    type: "success",
  });
};

const addErrorToastOfFormOfEntity = ({
  definition,
  error,
  mode,
}: PropsOfErrorToastOfFormOfEntity): void => {
  const action = ACTIONS_OF_FORM_OF_ENTITY[mode];
  const nameOfEntity = getNameOfEntity(definition);
  const capitalizedNameOfEntity = capitalizeFirst(nameOfEntity);

  toast.add({
    description: getMessageOfError(
      error,
      `We couldn't ${action.infinitive} this ${nameOfEntity} because an unexpected error occurred. Please try again.`,
    ),
    title: `${capitalizedNameOfEntity} ${action.infinitive} failed`,
    type: "error",
  });
};

const addNavigationErrorToastOfFormOfEntity = ({
  definition,
  mode,
  nameOfRecord,
}: PropsOfSuccessToastOfFormOfEntity): void => {
  const nameOfEntityInSingular = getNameOfEntity(definition);
  const nameOfEntityInPlural = getNameOfEntity(definition, { grammaticalNumber: "plural" });

  const action = ACTIONS_OF_FORM_OF_ENTITY[mode].past;

  toast.add({
    description: `“${nameOfRecord}” has been ${action} successfully, but we couldn't open its page. You can open it later from the ${nameOfEntityInPlural} list.`,
    title: `${capitalizeFirst(nameOfEntityInSingular)} ${action}, but its page could not be opened`,
    type: "warning",
  });
};

export {
  addErrorToastOfFormOfEntity,
  addNavigationErrorToastOfFormOfEntity,
  addSuccessToastOfFormOfEntity,
};
export type { ModeOfFormOfEntity };
