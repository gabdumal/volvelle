import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { FormForEntityLayout } from "@/shared/forms/layout/form-for-entity-layout";

const EXPECTED_NUMBER_OF_CANCEL_ATTEMPTS = 1;

const NAMES_OF_ENTITY = {
  indefiniteArticle: "a",
  plural: "projects",
  singular: "project",
} as const;

const renderForm = (onCancel: () => Promise<unknown>, onSubmit: () => Promise<unknown>) =>
  render(
    <FormForEntityLayout
      isSubmitting={false}
      mode="create"
      namesOfEntity={NAMES_OF_ENTITY}
      onCancel={onCancel}
      onSubmit={onSubmit}
    >
      <FieldSetOfForm title="Definitions">
        <input aria-label="Name" />
      </FieldSetOfForm>
    </FormForEntityLayout>,
  );

describe("FormForEntityLayout", () => {
  it("wraps form fields and actions in a FieldGroup", () => {
    const markup = renderToStaticMarkup(
      <FormForEntityLayout
        isSubmitting={false}
        mode="create"
        namesOfEntity={NAMES_OF_ENTITY}
        onCancel={async () => {
          await Promise.resolve();
        }}
        onSubmit={async () => {
          await Promise.resolve();
        }}
      >
        <FieldSetOfForm title="Definitions">
          <input aria-label="Name" />
        </FieldSetOfForm>
      </FormForEntityLayout>,
    );
    const markupOfForm = markup.slice(markup.indexOf("<form"), markup.indexOf("</form>"));

    expect(markupOfForm).toContain('data-slot="field-group"');
    expect(markupOfForm.indexOf('data-slot="field-group"')).toBeLessThan(
      markupOfForm.indexOf("<fieldset"),
    );
  });

  it("shows persistent contextual feedback when submission fails", async () => {
    const user = userEvent.setup();
    const error = new Error("The database is unavailable.");
    const onSubmit = vi.fn(async () => await Promise.reject(error));

    renderForm(async () => {
      await Promise.resolve();
    }, onSubmit);
    await user.click(screen.getByRole("button", { name: "Create" }));

    const announcement = await screen.findByRole("alert");

    expect(announcement).toHaveTextContent("Creation failed.");
    expect(announcement).toHaveTextContent("The form could not be submitted.");
    expect(screen.getByRole("button", { name: "Technical details" })).toBeInTheDocument();
  });

  it("keeps navigation failures visible and retryable after cancel", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn(async () => await Promise.reject(new Error("Navigation failed.")));

    renderForm(onCancel, async () => {
      await Promise.resolve();
    });
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Navigation failed.");
    expect(onCancel).toHaveBeenCalledTimes(EXPECTED_NUMBER_OF_CANCEL_ATTEMPTS);
  });
});
