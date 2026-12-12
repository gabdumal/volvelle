import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { ScreenReaderAnnouncement } from "@/shared/components/screen-reader-announcement";

describe("ScreenReaderAnnouncement", () => {
  it("announces politely by default", () => {
    render(<ScreenReaderAnnouncement>Loading the project.</ScreenReaderAnnouncement>);

    const announcement = screen.getByRole("status");

    expect(announcement).toHaveAttribute("aria-atomic", "true");
    expect(announcement).toHaveAttribute("aria-live", "polite");
    expect(announcement).toHaveClass("sr-only");
    expect(announcement).toHaveTextContent("Loading the project.");
  });

  it("uses an assertive alert when requested", () => {
    render(
      <ScreenReaderAnnouncement priority="assertive">
        An unexpected error occurred.
      </ScreenReaderAnnouncement>,
    );

    const announcement = screen.getByRole("alert");

    expect(announcement).toHaveAttribute("aria-atomic", "true");
    expect(announcement).toHaveAttribute("aria-live", "assertive");
    expect(announcement).toHaveClass("sr-only");
    expect(announcement).toHaveTextContent("An unexpected error occurred.");
  });
});
