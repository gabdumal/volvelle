import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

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
import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfDialogForEntityDeletion {
  deleteRecord: () => Promise<unknown>;
  descriptionOfDeletion?: string;
  isDeleting: boolean;
  nameOfRecord: string;
  namesOfEntity: NamesOfEntity;
  onSuccess: () => Promise<unknown>;
}

const DialogForEntityDeletion = ({
  deleteRecord,
  descriptionOfDeletion,
  isDeleting,
  nameOfRecord,
  namesOfEntity,
  onSuccess,
}: PropsOfDialogForEntityDeletion) => {
  const [isOpen, setIsOpen] = useState(false);
  const deleteLabel = isDeleting ? "Deleting..." : "Delete";

  const handleDelete = async (): Promise<void> => {
    try {
      await deleteRecord();
    } catch (error) {
      toast.add({
        description: getMessageOfError(
          error,
          `An unexpected error occurred while deleting the ${namesOfEntity.singular}. Please try again.`,
        ),
        title: `Unable to delete the ${namesOfEntity.singular}`,
        type: "error",
      });
      return;
    }

    setIsOpen(false);
    toast.add({
      description: `The ${namesOfEntity.singular} has been deleted successfully.`,
      title: `${capitalizeFirst(namesOfEntity.singular)} deleted`,
      type: "success",
    });

    try {
      await onSuccess();
    } catch {
      toast.add({
        description: `The ${namesOfEntity.singular} was deleted, but navigation failed. Please return to the ${namesOfEntity.plural} list.`,
        title: "Navigation failed",
        type: "error",
      });
    }
  };

  const handleDeleteClick = (): void => {
    handleDelete().catch((error: unknown) => {
      toast.add({
        description: getMessageOfError(
          error,
          `An unexpected error occurred while deleting the ${namesOfEntity.singular}.`,
        ),
        title: `Unable to delete the ${namesOfEntity.singular}`,
        type: "error",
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

export { DialogForEntityDeletion };
export type { PropsOfDialogForEntityDeletion };
