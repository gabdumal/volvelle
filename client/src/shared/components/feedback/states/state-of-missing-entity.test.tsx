import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";

const NAMES_OF_PROJECT = {
  indefiniteArticle: "a",
  plural: "projects",
  singular: "project",
} as const;

describe("StateOfMissingEntity", () => {
  it("announces the missing resource and offers a way back to its parent", () => {
    render(
      <StateOfMissingEntity
        namesOfEntity={NAMES_OF_PROJECT}
        returnToParent={{
          nameOfParent: "projects",
          renderLinkToParent: <a href="/projects" />,
        }}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Project not found. The requested project does not exist or may have been deleted.",
    );
    expect(screen.getByRole("heading", { name: "Project not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return to projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
  });
});
