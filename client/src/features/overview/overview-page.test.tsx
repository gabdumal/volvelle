import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { OverviewPage } from "./overview-page";

describe("OverviewPage", () => {
  it("renders the overview main landmark", () => {
    render(<OverviewPage />);

    expect(screen.getByRole("main")).toHaveTextContent("Overview");
  });
});
