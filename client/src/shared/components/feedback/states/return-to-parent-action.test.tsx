import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { ReturnToParentAction } from "@/shared/components/feedback/states/return-to-parent-action";

describe("ReturnToParentAction", () => {
  it("renders a navigation button with the configured parent label and link", () => {
    const markup = renderToStaticMarkup(
      <ReturnToParentAction
        nameOfParent="prototype"
        renderLinkToParent={<a href="/projects/example/prototypes/example">Parent</a>}
      />,
    );

    expect(markup).toContain('href="/projects/example/prototypes/example"');
    expect(markup).toContain("Return to prototype");
  });
});
