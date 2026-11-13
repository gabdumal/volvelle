import type { useNavigate } from "react-router";

import { IconTrash } from "@tabler/icons-react";

import type { useDeleteProjectMutation } from "@/features/projects/api/project-mutations";
import type { DefinitionsOfDomain } from "@/lib/definitions-of-domain";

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
  definitionsOfDomain: DefinitionsOfDomain;
  deleteProjectMutation: ReturnType<typeof useDeleteProjectMutation>;
  idOfRecord: string;
  isDeleteDialogOpen: boolean;
  nameOfRecord: string;
  navigate: ReturnType<typeof useNavigate>;
  setIsDeleteDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const DeleteEntityDialog = ({
  definitionsOfDomain,
  deleteProjectMutation,
  idOfRecord,
  isDeleteDialogOpen,
  nameOfRecord,
  navigate,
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
              : `An unexpected error occurred while deleting the ${definitionsOfDomain.entity.name.singular}. Please try again.`,
          title: `Unable to delete ${definitionsOfDomain.entity.name.singular}`,
          type: "error",
        });
      },
      onSuccess: async () => {
        setIsDeleteDialogOpen(false);

        toast.add({
          description: `The ${definitionsOfDomain.entity.name.singular} has been deleted successfully.`,
          title: `${capitalizeFirst(definitionsOfDomain.entity.name.singular)} deleted`,
          type: "success",
        });

        await navigateWithErrorToast(
          navigate,
          `/${definitionsOfDomain.routeName}`,
          {
            description: `The ${definitionsOfDomain.entity.name.singular} was deleted, but navigation failed. Please return to the ${definitionsOfDomain.entity.name.plural} list.`,
          },
        );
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
            This will permanently delete this{" "}
            {definitionsOfDomain.entity.name.singular}. This action cannot be
            undone.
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
