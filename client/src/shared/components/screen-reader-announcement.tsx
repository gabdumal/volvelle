import type { PropsWithChildren } from "react";

interface PropsOfScreenReaderAnnouncement extends PropsWithChildren {
  priority?: "assertive" | "polite";
}

const ScreenReaderAnnouncement = ({
  children,
  priority = "polite",
}: PropsOfScreenReaderAnnouncement) => (
  <span
    aria-atomic="true"
    aria-live={priority}
    className="sr-only"
    role={priority === "assertive" ? "alert" : "status"}
  >
    {children}
  </span>
);

export { ScreenReaderAnnouncement };
export type { PropsOfScreenReaderAnnouncement };
