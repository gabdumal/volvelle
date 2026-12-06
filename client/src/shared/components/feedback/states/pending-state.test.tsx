import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { PendingState } from "@/shared/components/feedback/states/pending-state";

describe("PendingState", () => {
  it("renders its spinner inside EmptyState when the empty variant is selected", () => {
    const markup = renderToStaticMarkup(<PendingState headingLevel="h3" variant="empty" />);

    expect(markup).toContain('data-slot="empty"');
    expect(markup).toContain('data-slot="empty-header"');
    expect(markup).toContain('data-slot="empty-icon"');
    expect(markup).toContain('data-slot="empty-title"');
    expect(markup).toContain('data-slot="spinner"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain("<h3");
    expect(markup).toContain("Loading");
    expect(markup).toContain("border border-dashed");
    expect(markup.indexOf('data-slot="empty"')).toBeLessThan(markup.indexOf('data-slot="spinner"'));
  });

  it("keeps the centered variant as the default", () => {
    const markup = renderToStaticMarkup(<PendingState />);

    expect(markup).not.toContain('data-slot="empty"');
    expect(markup).toContain('class="flex items-center justify-center"');
    expect(markup).toContain('data-slot="spinner"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain('aria-busy="true"');
  });
});
