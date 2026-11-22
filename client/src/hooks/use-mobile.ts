/* eslint-disable no-undefined */

import { useSyncExternalStore } from "react";

const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

const subscribeToMobileMediaQuery = (onStoreChange: () => void) => {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const mediaQuery = window.matchMedia(MOBILE_MEDIA_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);

  return () => {
    mediaQuery.removeEventListener("change", onStoreChange);
  };
};

const getIsMobileSnapshot = () =>
  typeof window !== "undefined" &&
  window.matchMedia(MOBILE_MEDIA_QUERY).matches;

const getServerIsMobileSnapshot = () => false;

const useIsMobile = () =>
  useSyncExternalStore(
    subscribeToMobileMediaQuery,
    getIsMobileSnapshot,
    getServerIsMobileSnapshot,
  );

export { useIsMobile };
