import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import type {
  RequestToCreateVariant_Deserialize,
  ResponseOfVariantCreation_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import {
  VARIANT,
  VARIANT_CREATION_REQUIREMENTS,
} from "@/features/variants/development/fixtures-of-variant";
import { createDefaultValuesOfFormOfVariantCreation } from "@/features/variants/forms/schemas/schema-of-form-of-variant-creation";
import { FormOfVariantCreation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/create/-components/form-of-variant-creation";
import { AT_LEAST_ONE } from "@/shared/lib/utils";

const DEFAULT_VALUES = createDefaultValuesOfFormOfVariantCreation(VARIANT_CREATION_REQUIREMENTS);
const EXPECTED_CALL_COUNT_OF_SUBMISSION = AT_LEAST_ONE;
const onCancel = async (): Promise<void> => {
  await Promise.resolve();
};

const createCreationResult = (alreadyExisted: boolean): ResponseOfVariantCreation_Serialize => ({
  alreadyExisted,
  variant: VARIANT,
});

const renderForm = (
  submit: (
    request: RequestToCreateVariant_Deserialize,
  ) => Promise<ResponseOfVariantCreation_Serialize>,
  callbacks?: {
    onOpenExistingVariant?: (variant: VariantInPrototypeList_Serialize) => Promise<void>;
    onSuccess?: (variant: VariantInPrototypeList_Serialize) => Promise<void>;
  },
) =>
  render(
    <FormOfVariantCreation
      defaultValues={DEFAULT_VALUES}
      onCancel={onCancel}
      onOpenExistingVariant={callbacks?.onOpenExistingVariant ?? onCancel}
      onSuccess={callbacks?.onSuccess ?? onCancel}
      requirements={VARIANT_CREATION_REQUIREMENTS}
      submit={submit}
    />,
  );

describe("FormOfVariantCreation", () => {
  it("submits the selected configuration and navigates after creating a new Variant", async () => {
    const user = userEvent.setup();
    const submit = vi.fn(async () => await Promise.resolve(createCreationResult(false)));
    const onSuccess = vi.fn(onCancel);

    renderForm(submit, { onSuccess });
    await user.type(screen.getByRole("textbox", { name: "Name (optional)" }), "Manual setup");
    await user.click(screen.getByRole("radio", { name: "Included" }));
    await user.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(submit).toHaveBeenCalledTimes(EXPECTED_CALL_COUNT_OF_SUBMISSION);
      expect(onSuccess).toHaveBeenCalledWith(VARIANT);
    });
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        idOfPrototype: VARIANT_CREATION_REQUIREMENTS.idOfPrototype,
        isActive: true,
        name: "Manual setup",
        optionSelections: DEFAULT_VALUES.optionSelections,
      }),
    );
  });

  it("preserves form values when an equivalent Variant is reused and offers both choices", async () => {
    const user = userEvent.setup();
    const submit = vi.fn(async () => await Promise.resolve(createCreationResult(true)));
    const onOpenExistingVariant = vi.fn(onCancel);
    const onSuccess = vi.fn(onCancel);

    renderForm(submit, { onOpenExistingVariant, onSuccess });
    const nameField = screen.getByRole("textbox", { name: "Name (optional)" });
    await user.type(nameField, "Keep these entries");
    const hiddenOption = screen.getByRole("radio", { name: "Hidden" });
    await user.click(hiddenOption);
    expect(hiddenOption).toBeChecked();
    const boardSizeSelector = screen.getByRole("combobox", { name: "Board Size" });
    await user.click(boardSizeSelector);
    await user.click(await screen.findByRole("option", { name: "9 × 9" }));
    await user.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(submit).toHaveBeenCalledTimes(EXPECTED_CALL_COUNT_OF_SUBMISSION);
    });
    expect(await screen.findByText("An equivalent Variant already exists")).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onOpenExistingVariant).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        isActive: false,
        name: "Keep these entries",
      }),
    );

    await user.click(screen.getByRole("button", { name: "Return to form" }));
    expect(nameField).toHaveValue("Keep these entries");
    expect(screen.getByRole("radio", { name: "Hidden" })).toBeChecked();
    expect(boardSizeSelector).toHaveTextContent("9 × 9");

    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("An equivalent Variant already exists")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "View existing Variant" }));

    await waitFor(() => {
      expect(onOpenExistingVariant).toHaveBeenCalledWith(VARIANT);
    });
  });

  it("keeps entries visible and reports compilation failures", async () => {
    const user = userEvent.setup();
    const submit = vi.fn(async () => await Promise.reject(new Error("Ludii compilation failed.")));

    renderForm(submit);
    const nameField = screen.getByRole("textbox", { name: "Name (optional)" });
    await user.type(nameField, "Retry this configuration");
    await user.click(screen.getByRole("radio", { name: "Included" }));
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText("Variant creation failed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Technical details" }));
    expect(await screen.findByText("Ludii compilation failed.")).toBeInTheDocument();
    expect(nameField).toHaveValue("Retry this configuration");
    expect(screen.getByRole("radio", { name: "Included" })).toBeChecked();
  });
});
