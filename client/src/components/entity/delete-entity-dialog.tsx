import type { useNavigate } from "react-router";

import { IconTrash } from "@tabler/icons-react";

import type { useDeleteProjectMutation } from "@/features/projects/api/project-mutations";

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
import { navigateWithErrorToast } from "@/lib/navigate-with-error-toast";

interface PropsOfDeleteEntityDialog {
  deleteProjectMutation: ReturnType<typeof useDeleteProjectMutation>;
  entityNameInPlural: string;
  entityNameInSingular: string;
  idOfRecord: string;
  isDeleteDialogOpen: boolean;
  nameOfRecord: string;
  navigate: ReturnType<typeof useNavigate>;
  routeName: string;
  setIsDeleteDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const DeleteEntityDialog = ({
  deleteProjectMutation,
  entityNameInPlural,
  entityNameInSingular,
  idOfRecord,
  isDeleteDialogOpen,
  nameOfRecord,
  navigate,
  routeName,
  setIsDeleteDialogOpen,
}: PropsOfDeleteEntityDialog) => {
  const handleDelete = () => {
    if (typeof idOfRecord !== "string" || idOfRecord.length === emptyText) {
      return;
    }

    deleteProjectMutation.mutate(idOfRecord, {
      onError: (error: unknown) => {
        toast.add({
          description:
            error instanceof Error
              ? error.message
              : `An unexpected error occurred while deleting the ${entityNameInSingular}. Please try again.`,
          title: `Unable to delete ${entityNameInSingular}`,
          type: "error",
        });
      },
      onSuccess: () => {
        setIsDeleteDialogOpen(false);

        toast.add({
          description: `The ${entityNameInSingular} has been deleted successfully.`,
          title: `${capitalizeFirst(entityNameInSingular)} deleted`,
          type: "success",
        });

        navigateWithErrorToast(navigate, `/${routeName}`, {
          description: `The ${entityNameInSingular} was deleted, but navigation failed. Please return to the ${entityNameInPlural} list.`,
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
            This will permanently delete this {entityNameInSingular}. This
            action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteProjectMutation.isPending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={deleteProjectMutation.isPending}
            onClick={handleDelete}
            variant="destructive"
          >
            <IconTrash />
            {deleteProjectMutation.isPending ? "Deleting..." : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export { DeleteEntityDialog };
