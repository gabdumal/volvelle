import type { useNavigate } from "react-router";

import { IconTrash } from "@tabler/icons-react";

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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { capitalizeFirst } from "@/lib/capitalize";
import { emptyText } from "@/lib/definitions";
import { formatErrorMessage } from "@/lib/format-error-message";
import { navigateWithErrorToast } from "@/lib/navigate-with-error-toast";

interface DeleteCallbacksOfEntity {
  onError: (error: unknown) => void;
  onSuccess: () => void;
}

type DeleteRecordOfEntity = (
  id: string,
  callbacks: DeleteCallbacksOfEntity,
) => void;

interface PropsOfDeleteEntityDialog {
  deleteRecord: DeleteRecordOfEntity;
  nameOfEntityInPlural: string;
  nameOfEntityInSingular: string;
  idOfRecord: string;
  isDeleteDialogOpen: boolean;
  isDeleting: boolean;
  nameOfRecord: string;
  navigate: ReturnType<typeof useNavigate>;
  setIsDeleteDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toList: string;
}

const DeleteEntityDialog = ({
  deleteRecord,
  nameOfEntityInPlural,
  nameOfEntityInSingular,
  idOfRecord,
  isDeleteDialogOpen,
  isDeleting,
  nameOfRecord,
  navigate,
  setIsDeleteDialogOpen,
  toList,
}: PropsOfDeleteEntityDialog) => {
  const handleDelete = () => {
    if (typeof idOfRecord !== "string" || idOfRecord.length === emptyText) {
      return;
    }

    deleteRecord(idOfRecord, {
      onError: (error: unknown) => {
        toast.add({
          description: formatErrorMessage(
            error,
            `An unexpected error occurred while deleting the ${nameOfEntityInSingular}. Please try again.`,
          ),
          title: `Unable to delete the ${nameOfEntityInSingular}`,
          type: "error",
        });
      },
      onSuccess: () => {
        setIsDeleteDialogOpen(false);

        toast.add({
          description: `The ${nameOfEntityInSingular} has been deleted successfully.`,
          title: `${capitalizeFirst(nameOfEntityInSingular)} deleted`,
          type: "success",
        });

        navigateWithErrorToast(navigate, toList, {
          description:
            `The ${nameOfEntityInSingular} was deleted, but navigation failed. ` +
            `Please return to the ${nameOfEntityInPlural} list.`,
        });
      },
    });
  };

  return (
    <AlertDialog onOpenChange={setIsDeleteDialogOpen} open={isDeleteDialogOpen}>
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
            This will permanently delete this {nameOfEntityInSingular}. This
            action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={isDeleting}
            onClick={handleDelete}
            variant="destructive"
          >
            <IconTrash />
            {isDeleting ? "Deleting..." : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export { DeleteEntityDialog };
