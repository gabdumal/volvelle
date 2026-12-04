import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DialogForResourceDeletion } from "@/shared/components/resources/dialog-for-resource-deletion";
import { toast } from "@/shared/components/ui/toast";

const NAMES_OF_PROJECT = {
  indefiniteArticle: "a",
  plural: "projects",
  singular: "project",
} as const;

const EXPECTED_NUMBER_OF_NOTIFICATIONS = 1;

const renderDeletionDialog = (
  deleteRecord: () => Promise<unknown>,
  onSuccess: () => Promise<unknown>,
) =>
  render(
    <DialogForResourceDeletion
      deleteRecord={deleteRecord}
      isDeleting={false}
      nameOfRecord="Example project"
      namesOfEntity={NAMES_OF_PROJECT}
      onSuccess={onSuccess}
    />,
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DialogForResourceDeletion", () => {
  it("closes the dialog before showing a notification when deletion fails", async () => {
    const user = userEvent.setup();
    const toastAdd = vi.spyOn(toast, "add");
    const deleteRecord = vi.fn(
      async () => await Promise.reject(new Error("Foreign key constraint failed")),
    );
    const onSuccess = vi.fn(async () => {
      await Promise.resolve();
    });

    renderDeletionDialog(deleteRecord, onSuccess);

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    expect(toastAdd).toHaveBeenCalledTimes(EXPECTED_NUMBER_OF_NOTIFICATIONS);
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
