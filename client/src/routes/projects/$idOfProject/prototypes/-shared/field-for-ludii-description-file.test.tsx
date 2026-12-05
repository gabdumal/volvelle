import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { FieldForLudiiDescriptionFile } from "@/routes/projects/$idOfProject/prototypes/-shared/field-for-ludii-description-file";

const MESSAGE_OF_READ_ERROR = "The selected file could not be read. Please choose it again.";

const createFileWithText = (name: string, content: string): File => {
  const file = new File([content], name, { type: "text/plain" });
  Object.defineProperty(file, "text", { value: async () => await Promise.resolve(content) });
  return file;
};

const renderField = () => {
  const onContentChange = vi.fn();
  const onChangeOfNameOfSourceFile = vi.fn();
  const onContentBlur = vi.fn();
  const onBlurOfNameOfSourceFile = vi.fn();

  const view = render(
    <FieldForLudiiDescriptionFile
      contentErrors={[]}
      errorsOfNameOfSourceFile={[]}
      onBlurOfNameOfSourceFile={() => {
        onBlurOfNameOfSourceFile();
      }}
      onChangeOfNameOfSourceFile={(nameOfFile) => {
        onChangeOfNameOfSourceFile(nameOfFile);
      }}
      onContentBlur={() => {
        onContentBlur();
      }}
      onContentChange={(content) => {
        onContentChange(content);
      }}
    />,
  );

  return {
    ...view,
    onBlurOfNameOfSourceFile,
    onChangeOfNameOfSourceFile,
    onContentBlur,
    onContentChange,
  };
};

describe("FieldForLudiiDescriptionFile", () => {
  it("reads a selected Ludii file and updates the filename and source fields", async () => {
    const user = userEvent.setup();
    const { onChangeOfNameOfSourceFile, onContentChange } = renderField();
    const file = createFileWithText("chess.lud", '(game "Chess")');

    await user.upload(screen.getByLabelText(/Ludii description file/u), file);

    await waitFor(() => {
      expect(onContentChange).toHaveBeenLastCalledWith('(game "Chess")');
      expect(onChangeOfNameOfSourceFile).toHaveBeenLastCalledWith("chess.lud");
    });
    expect(screen.getByText("chess.lud")).toBeInTheDocument();
  });

  it("does not accept files without the Ludii filename extension", async () => {
    const user = userEvent.setup();
    const { onChangeOfNameOfSourceFile, onContentChange } = renderField();
    const file = createFileWithText("notes.txt", "not a Ludii game");

    await user.upload(screen.getByLabelText(/Ludii description file/u), file);

    expect(onContentChange).not.toHaveBeenCalled();
    expect(onChangeOfNameOfSourceFile).not.toHaveBeenCalled();
  });

  it("reports file read failures without setting the filename or content", async () => {
    const user = userEvent.setup();
    const { onChangeOfNameOfSourceFile, onContentChange } = renderField();
    const file = new File(["unreadable"], "broken.lud", { type: "text/plain" });
    Object.defineProperty(file, "text", {
      value: async () => await Promise.reject(new Error("read failed")),
    });

    await user.upload(screen.getByLabelText(/Ludii description file/u), file);

    expect(await screen.findByText(MESSAGE_OF_READ_ERROR)).toBeInTheDocument();
    expect(onChangeOfNameOfSourceFile).toHaveBeenCalledWith("");
    expect(onContentChange).toHaveBeenCalledWith("");
  });

  it("clears a successfully selected file and its form values", async () => {
    const user = userEvent.setup();
    const { onChangeOfNameOfSourceFile, onContentChange } = renderField();
    const file = createFileWithText("checkers.lud", '(game "Checkers")');

    await user.upload(screen.getByLabelText(/Ludii description file/u), file);
    await screen.findByText("checkers.lud");
    await user.click(
      screen.getByRole("button", { name: "Remove selected Ludii description file" }),
    );

    expect(screen.getByLabelText(/Ludii description file/u)).toBeInTheDocument();
    expect(onContentChange).toHaveBeenLastCalledWith("");
    expect(onChangeOfNameOfSourceFile).toHaveBeenLastCalledWith("");
  });

  it("ignores a file read that resolves after the field unmounts", async () => {
    const user = userEvent.setup();
    const { onContentChange, unmount } = renderField();
    let resolveRead: (content: string) => void = () => {
      throw new Error("The file read promise was not initialized.");
    };
    const promiseOfContent = new Promise<string>((resolve) => {
      resolveRead = resolve;
    });
    const file = new File(["pending"], "pending.lud", { type: "text/plain" });
    Object.defineProperty(file, "text", { value: async () => await promiseOfContent });

    await user.upload(screen.getByLabelText(/Ludii description file/u), file);
    expect(screen.getByRole("status")).toBeInTheDocument();

    unmount();
    await act(async () => {
      resolveRead("late content");
      await promiseOfContent;
    });

    expect(onContentChange).not.toHaveBeenCalledWith("late content");
  });
});
