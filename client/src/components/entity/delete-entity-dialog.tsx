import type { useNavigate } from "react-router";

import { IconTrash } from "@tabler/icons-react";

import type { useDeleteProjectMutation } from "@/features/projects/api/project-mutations";
import type { DomainDefinitions } from "@/lib/domain-definitions";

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

interface PropsOfDeleteEntityDialog {
  deleteProjectMutation: ReturnType<typeof useDeleteProjectMutation>;
  domainDefinitions: DomainDefinitions;
  entityId: string;
  entityName: string;
  isDeleteDialogOpen: boolean;
  navigate: ReturnType<typeof useNavigate>;
  setIsDeleteDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const DeleteEntityDialog = ({
  deleteProjectMutation,
  domainDefinitions,
  entityId,
  entityName,
  isDeleteDialogOpen,
  navigate,
  setIsDeleteDialogOpen,
}: PropsOfDeleteEntityDialog) => {
  const handleDelete = () => {
    if (typeof entityId !== "string" || entityId.length === emptyText) {
      return;
    }

    deleteProjectMutation.mutate(entityId, {
      onError: (error: unknown) => {
        toast.add({
          description:
            error instanceof Error
              ? error.message
              : `An unexpected error occurred while deleting the ${domainDefinitions.entityNameInSingular}. Please try again.`,
          title: `Unable to delete ${domainDefinitions.entityNameInSingular}`,
          type: "error",
        });
      },
      onSuccess: () => {
        setIsDeleteDialogOpen(false);

        toast.add({
          description: `The ${domainDefinitions.entityNameInSingular} has been deleted successfully.`,
          title: `${capitalizeFirst(domainDefinitions.entityNameInSingular)} deleted`,
          type: "success",
        });

        Promise.resolve(navigate(`/${domainDefinitions.routeName}`)).catch(
          () => {
            toast.add({
              description: `The ${domainDefinitions.entityNameInSingular} was deleted, but navigation failed. Please return to the ${domainDefinitions.entityNameInPlural} list.`,
              title: "Navigation failed",
              type: "error",
            });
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
          <AlertDialogTitle>Delete “{entityName}”?</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently delete this{" "}
            {domainDefinitions.entityNameInSingular}. This action cannot be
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
