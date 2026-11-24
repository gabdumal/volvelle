import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { NotFoundPage } from "./not-found-page";

describe("NotFoundPage", () => {
  it("renders the not-found main landmark", () => {
    render(<NotFoundPage />);

    expect(screen.getByRole("main")).toHaveTextContent("Not found");
  });
});
