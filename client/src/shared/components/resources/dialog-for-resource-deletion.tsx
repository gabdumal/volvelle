import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { Feedback } from "@/shared/components/feedback/feedback";
import {
  addSuccessNotification,
  addWarningNotification,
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
import { reportError } from "@/shared/diagnostics/report-error";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfDialogForResourceDeletion {
  deleteRecord: () => Promise<unknown>;
  descriptionOfDeletion?: string;
  isDeleting: boolean;
  isDisabled?: boolean;
  nameOfRecord: string;
  namesOfEntity: NamesOfEntity;
  onSuccess: () => Promise<unknown>;
}

const DialogForResourceDeletion = ({
  deleteRecord,
  descriptionOfDeletion,
  isDeleting,
  isDisabled = false,
  nameOfRecord,
  namesOfEntity,
  onSuccess,
}: PropsOfDialogForResourceDeletion) => {
  const [isOpen, setIsOpen] = useState(false);
  const [errorOfDeletion, setErrorOfDeletion] = useState<unknown>(null);
  const deleteLabel = isDeleting ? "Deleting…" : "Delete";

  const handleOpenChange = (open: boolean): void => {
    setIsOpen(open);
    if (open) {
      setErrorOfDeletion(null);
    }
  };

  const handleDelete = async (): Promise<void> => {
    await deleteRecord();

    setIsOpen(false);
    addSuccessNotification({
      description: `The ${namesOfEntity.singular} has been deleted successfully.`,
      title: `${capitalizeFirst(namesOfEntity.singular)} deleted`,
    });

    try {
      await onSuccess();
    } catch (navigationError: unknown) {
      reportError(navigationError, {
        boundary: "feedback",
        component: "DialogForResourceDeletion",
        operation: "navigate after successful deletion",
        resource: namesOfEntity.singular,
      });
      addWarningNotification({
        description: `The ${namesOfEntity.singular} was deleted, but navigation failed. Please return to the ${namesOfEntity.plural} list.`,
        title: "Navigation failed",
      });
    }
  };

  const handleDeleteClick = (): void => {
    setErrorOfDeletion(null);
    handleDelete().catch(setErrorOfDeletion);
  };

  return (
    <AlertDialog onOpenChange={handleOpenChange} open={isOpen}>
      <AlertDialogTrigger
        render={
          <Button disabled={isDeleting || isDisabled} size="sm" variant="destructive">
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
        {errorOfDeletion === null ? null : (
          <Feedback
            assertive
            border="simple"
            description={`The ${namesOfEntity.singular} could not be deleted. The dialog remains open so you can review the error and retry.`}
            error={errorOfDeletion}
            headingLevel="h3"
            title={`Unable to delete ${namesOfEntity.singular}`}
            tone="destructive"
          />
        )}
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
