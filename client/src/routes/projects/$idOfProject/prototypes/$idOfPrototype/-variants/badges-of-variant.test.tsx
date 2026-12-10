import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import {
  PROTOTYPE_CONFIGURATION,
  VARIANT,
  VARIANT_WITHOUT_ORIGIN,
} from "@/features/variants/development/fixtures-of-variant";
import {
  BadgesOfVariantOptionSelections,
  BadgesOfVariantOrigins,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/badges-of-variant";

describe("Variant badges", () => {
  it("labels each selected Item with its option", () => {
    render(
      <BadgesOfVariantOptionSelections
        options={PROTOTYPE_CONFIGURATION.options}
        variant={VARIANT}
      />,
    );

    expect(screen.getByText("Board Size: 7 × 7")).toBeInTheDocument();
    expect(screen.getByText("Players: 2 players")).toBeInTheDocument();
  });

  it("shows an explicit empty state when there are no option–item selections", () => {
    render(
      <BadgesOfVariantOptionSelections
        options={PROTOTYPE_CONFIGURATION.options}
        variant={{ ...VARIANT_WITHOUT_ORIGIN, optionSelections: [] }}
      />,
    );

    expect(screen.getByText("No option–item selections")).toBeInTheDocument();
  });

  it("renders origin associations returned with the Variant", () => {
    render(<BadgesOfVariantOrigins origins={VARIANT.origins} />);

    expect(screen.getByText("Default game")).toBeInTheDocument();
    expect(screen.getByText("Board Options")).toBeInTheDocument();
  });
});
