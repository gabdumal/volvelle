import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";

describe("ResultsOfDataTable", () => {
  it("announces the current result count as a polite status", () => {
    const markup = renderToStaticMarkup(
      <ResultsOfDataTable countOfItems={3} countOfTotalItems={8} label="variants shown" />,
    );

    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain("3 of 8 variants shown");
  });
});
