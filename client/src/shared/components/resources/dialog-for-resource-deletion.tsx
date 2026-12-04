import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  addErrorNotification,
  addSuccessNotification,
} from "@/shared/components/feedback/notifications/add-notification";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/components/ui/alert-dialog";
import { Button } from "@/shared/components/ui/button";
import { getMessageOfError } from "@/shared/lib/errors";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfDialogForResourceDeletion {
  deleteRecord: () => Promise<unknown>;
  descriptionOfDeletion?: string;
  isDeleting: boolean;
  nameOfRecord: string;
  namesOfEntity: NamesOfEntity;
  onSuccess: () => Promise<unknown>;
}

const DialogForResourceDeletion = ({
  deleteRecord,
  descriptionOfDeletion,
  isDeleting,
  nameOfRecord,
  namesOfEntity,
  onSuccess,
}: PropsOfDialogForResourceDeletion) => {
  const [isOpen, setIsOpen] = useState(false);
  const deleteLabel = isDeleting ? "Deleting..." : "Delete";

  const handleDelete = async (): Promise<void> => {
    try {
      await deleteRecord();
    } catch (error) {
      addErrorNotification({
        description: getMessageOfError(
          error,
          `An unexpected error occurred while deleting the ${namesOfEntity.singular}. Please try again.`,
        ),
        title: `Unable to delete the ${namesOfEntity.singular}`,
      });
      return;
    }

    setIsOpen(false);
    addSuccessNotification({
      description: `The ${namesOfEntity.singular} has been deleted successfully.`,
      title: `${capitalizeFirst(namesOfEntity.singular)} deleted`,
    });

    try {
      await onSuccess();
    } catch {
      addErrorNotification({
        description: `The ${namesOfEntity.singular} was deleted, but navigation failed. Please return to the ${namesOfEntity.plural} list.`,
        title: "Navigation failed",
      });
    }
  };

  const handleDeleteClick = (): void => {
    handleDelete().catch((error: unknown) => {
      addErrorNotification({
        description: getMessageOfError(
          error,
          `An unexpected error occurred while deleting the ${namesOfEntity.singular}.`,
        ),
        title: `Unable to delete the ${namesOfEntity.singular}`,
      });
    });
  };

  return (
    <AlertDialog onOpenChange={setIsOpen} open={isOpen}>
      <AlertDialogTrigger
        render={
          <Button disabled={isDeleting} size="sm" variant="destructive">
            <IconTrash />
            Delete
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{nameOfRecord}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {descriptionOfDeletion ??
              `This will permanently delete this ${namesOfEntity.singular}. This action cannot be undone.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={isDeleting}
            onClick={handleDeleteClick}
            variant="destructive"
          >
            <IconTrash />
            {deleteLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export { DialogForResourceDeletion };
export type { PropsOfDialogForResourceDeletion };
