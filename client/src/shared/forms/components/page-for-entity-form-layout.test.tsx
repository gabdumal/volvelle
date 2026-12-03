import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { FieldSetOfForm } from "@/shared/forms/components/field-set-of-form";
import { PageForEntityFormLayout } from "@/shared/forms/components/page-for-entity-form-layout";

const NAMES_OF_ENTITY = {
  indefiniteArticle: "a",
  plural: "projects",
  singular: "project",
} as const;

describe("PageForEntityFormLayout", () => {
  it("wraps form fields and actions in a FieldGroup", () => {
    const markup = renderToStaticMarkup(
      <PageForEntityFormLayout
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
      </PageForEntityFormLayout>,
    );
    const markupOfForm = markup.slice(markup.indexOf("<form"), markup.indexOf("</form>"));

    expect(markupOfForm).toContain('data-slot="field-group"');
    expect(markupOfForm.indexOf('data-slot="field-group"')).toBeLessThan(
      markupOfForm.indexOf("<fieldset"),
    );
  });
});
