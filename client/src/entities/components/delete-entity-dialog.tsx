import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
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

interface PropsOfDeleteEntityDialog {
  definition: DefinitionOfEntity;
  deleteRecord: () => Promise<unknown>;
  isDeleting: boolean;
  nameOfRecord: string;
  onSuccess: () => Promise<unknown>;
}

const DeleteEntityDialog = ({
  definition,
  deleteRecord,
  isDeleting,
  nameOfRecord,
  onSuccess,
}: PropsOfDeleteEntityDialog) => {
  const nameOfEntityInSingular = getNameOfEntity(definition);
  const nameOfEntityInPlural = getNameOfEntity(definition, { grammaticalNumber: "plural" });

  const [isOpen, setIsOpen] = useState(false);
  let deleteLabel = "Delete";

  if (isDeleting) {
    deleteLabel = "Deleting...";
  }

  const handleDelete = async () => {
    try {
      await deleteRecord();
      setIsOpen(false);
      toast.add({
        description: `The ${nameOfEntityInSingular} has been deleted successfully.`,
        title: `${capitalizeFirst(nameOfEntityInSingular)} deleted`,
        type: "success",
      });
      try {
        await onSuccess();
      } catch {
        toast.add({
          description: `The ${nameOfEntityInSingular} was deleted, but navigation failed. Please return to the ${nameOfEntityInPlural} list.`,
          title: "Navigation failed",
          type: "error",
        });
      }
    } catch (error) {
      toast.add({
        description: getMessageOfError(
          error,
          `An unexpected error occurred while deleting the ${nameOfEntityInSingular}. Please try again.`,
        ),
        title: `Unable to delete the ${nameOfEntityInSingular}`,
        type: "error",
      });
    }
  };

  return (
    <AlertDialog onOpenChange={setIsOpen} open={isOpen}>
      <AlertDialogTrigger
        render={
          <Button size="sm" variant="destructive">
            <IconTrash />
            Delete
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{nameOfRecord}”?</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently delete this {nameOfEntityInSingular}. This action cannot be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={isDeleting}
            onClick={() => {
              handleDelete().catch(() => {
                toast.add({
                  description: `An unexpected error occurred while deleting the ${nameOfEntityInSingular}.`,
                  title: `Unable to delete the ${nameOfEntityInSingular}`,
                  type: "error",
                });
              });
            }}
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

export { DeleteEntityDialog };
export type { PropsOfDeleteEntityDialog };
