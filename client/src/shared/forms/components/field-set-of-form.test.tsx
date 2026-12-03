import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { FieldSetOfForm } from "@/shared/forms/components/field-set-of-form";

describe("FieldSetOfForm", () => {
  it("renders a semantic fieldset with a legend and optional description", () => {
    const markup = renderToStaticMarkup(
      <FieldSetOfForm description="Describe the configuration." title="Definitions">
        <input aria-label="Name" />
      </FieldSetOfForm>,
    );

    expect(markup).toContain("<fieldset");
    expect(markup).toContain("<legend");
    expect(markup).toContain("Definitions");
    expect(markup).toContain("Describe the configuration.");
  });

  it("does not render an empty description", () => {
    const markup = renderToStaticMarkup(
      <FieldSetOfForm title="Player assignments">
        <input aria-label="Agent" />
      </FieldSetOfForm>,
    );

    expect(markup).toContain("Player assignments");
    expect(markup).not.toContain('data-slot="field-description"');
  });
});
