import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";

describe("SkeletonOfDataTable", () => {
  it("exposes loading state to assistive technology", () => {
    const markup = renderToStaticMarkup(<SkeletonOfDataTable />);

    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain("Loading collection");
  });

  it("announces the loading label supplied by its owning section", () => {
    const markup = renderToStaticMarkup(<SkeletonOfDataTable label="Loading variants…" />);

    expect(markup).toContain("Loading variants…");
    expect(markup).toContain('aria-live="polite"');
  });
});
