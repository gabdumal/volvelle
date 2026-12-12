import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { ScreenReaderAnnouncement } from "@/shared/components/screen-reader-announcement";

const AnnouncementOfCurrentRoute = () => {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const previousPathname = useRef<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    const main = document.getElementById("main-content");
    let observer: MutationObserver | null = null;
    let frame: number | null = null;

    if (main !== null) {
      const shouldMoveFocus =
        previousPathname.current !== null && previousPathname.current !== pathname;
      previousPathname.current = pathname;

      const publishPageTitle = (): boolean => {
        const heading = main.querySelector<HTMLElement>("[data-page-title]");

        if (heading === null) {
          return false;
        }

        const title = heading.textContent.trim();

        if (title === "") {
          return false;
        }

        setAnnouncement("");
        frame = window.requestAnimationFrame(() => {
          setAnnouncement(title);

          if (shouldMoveFocus) {
            main.focus({ preventScroll: true });
          }
        });

        return true;
      };

      if (!publishPageTitle()) {
        observer = new MutationObserver(() => {
          if (publishPageTitle()) {
            observer?.disconnect();
          }
        });
        observer.observe(main, { characterData: true, childList: true, subtree: true });
      }
    }

    return () => {
      observer?.disconnect();

      if (frame !== null) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, [pathname]);

  return <ScreenReaderAnnouncement>{announcement}</ScreenReaderAnnouncement>;
};

export { AnnouncementOfCurrentRoute };
