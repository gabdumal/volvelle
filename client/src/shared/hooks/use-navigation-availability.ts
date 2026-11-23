import { useSyncExternalStore } from "react";

type NavigationApi = EventTarget & {
  canGoBack: boolean;
  canGoForward: boolean;
};

interface NavigationAvailability {
  canGoBack: boolean;
  canGoForward: boolean;
}

const isNavigationApi = (value: unknown): value is NavigationApi => {
  if (!(value instanceof EventTarget)) {
    return false;
  }

  if (!("canGoBack" in value)) {
    return false;
  }

  if (!("canGoForward" in value)) {
    return false;
  }

  if (typeof value.canGoBack !== "boolean") {
    return false;
  }

  return typeof value.canGoForward === "boolean";
};

const getNavigationApi = (): NavigationApi | null => {
  if (typeof window === "undefined") {
    return null;
  }

  const navigation: unknown = Reflect.get(window, "navigation");

  if (isNavigationApi(navigation)) {
    return navigation;
  }

  return null;
};

const subscribeToNavigation = (onStoreChange: () => void) => {
  const navigation = getNavigationApi();
  const eventTarget = navigation === null ? window : navigation;
  const eventName = navigation === null ? "pageshow" : "currententrychange";

  eventTarget.addEventListener(eventName, onStoreChange);

  return () => {
    eventTarget.removeEventListener(eventName, onStoreChange);
  };
};

const getCanGoBackSnapshot = () => getNavigationApi()?.canGoBack ?? true;
const getCanGoForwardSnapshot = () => getNavigationApi()?.canGoForward ?? true;
const getServerNavigationSnapshot = () => true;

const useNavigationAvailability = (): NavigationAvailability => {
  const canGoBack = useSyncExternalStore(
    subscribeToNavigation,
    getCanGoBackSnapshot,
    getServerNavigationSnapshot,
  );
  const canGoForward = useSyncExternalStore(
    subscribeToNavigation,
    getCanGoForwardSnapshot,
    getServerNavigationSnapshot,
  );

  return { canGoBack, canGoForward };
};

export { useNavigationAvailability };
