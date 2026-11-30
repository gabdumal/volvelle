import { useSyncExternalStore } from "react";

const MEDIA_QUERY_FOR_MOBILE = "(max-width: 767px)";

const subscribeToMobileMediaQuery = (onStoreChange: () => void) => {
  const mediaQuery = window.matchMedia(MEDIA_QUERY_FOR_MOBILE);
  mediaQuery.addEventListener("change", onStoreChange);

  return () => {
    mediaQuery.removeEventListener("change", onStoreChange);
  };
};

const getIsMobileSnapshot = () => {
  if (typeof window === "undefined") {
    return false;
  }

  return window.matchMedia(MEDIA_QUERY_FOR_MOBILE).matches;
};

const getServerIsMobileSnapshot = () => false;

const useIsMobile = () =>
  useSyncExternalStore(subscribeToMobileMediaQuery, getIsMobileSnapshot, getServerIsMobileSnapshot);

export { useIsMobile };
