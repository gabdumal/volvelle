import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import {
  VARIANT,
  VARIANT_WITHOUT_ORIGIN,
} from "@/features/variants/development/fixtures-of-variant";
import { BadgesOfVariantOptionSelections } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/badges-of-variant";

describe("BadgesOfVariantOptionSelections", () => {
  it("shows compiled option descriptions when category metadata is unavailable", () => {
    render(<BadgesOfVariantOptionSelections categories={[]} variant={VARIANT} />);

    expect(screen.getByText("Board Size/7x7")).toBeInTheDocument();
    expect(screen.getByText("Players/2")).toBeInTheDocument();
  });

  it("shows the default options label when no selections are in effect", () => {
    render(
      <BadgesOfVariantOptionSelections
        categories={[]}
        variant={{ ...VARIANT_WITHOUT_ORIGIN, optionSelections: [], optionsInEffect: [] }}
      />,
    );

    expect(screen.getByText("Default options")).toBeInTheDocument();
  });
});
