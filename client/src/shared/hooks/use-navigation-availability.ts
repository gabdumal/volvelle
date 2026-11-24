import { useRouter } from "@tanstack/react-router";
import { useCallback, useSyncExternalStore } from "react";

interface NavigationApiLike {
  addEventListener: (type: "currententrychange", listener: () => void) => void;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  removeEventListener: (type: "currententrychange", listener: () => void) => void;
}

interface NavigationAvailabilitySource {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
}

type NavigationAvailabilitySnapshot = "back-and-forward" | "back" | "forward" | "neither";

const NAVIGATION_BACK_AND_FORWARD = "back-and-forward";
const NAVIGATION_BACK_ONLY = "back";
const NAVIGATION_FORWARD_ONLY = "forward";
const NAVIGATION_NEITHER = "neither";

const isNavigationApiLike = (value: unknown): value is NavigationApiLike =>
  typeof value === "object" &&
  value !== null &&
  "canGoBack" in value &&
  typeof value.canGoBack === "boolean" &&
  "canGoForward" in value &&
  typeof value.canGoForward === "boolean" &&
  "addEventListener" in value &&
  typeof value.addEventListener === "function" &&
  "removeEventListener" in value &&
  typeof value.removeEventListener === "function";

const getNavigationApi = (): NavigationApiLike | null => {
  if (typeof window === "undefined") {
    return null;
  }

  const navigation: unknown = Reflect.get(window, "navigation");

  return isNavigationApiLike(navigation) ? navigation : null;
};

const readNavigationAvailabilitySnapshot = (
  navigation: NavigationAvailabilitySource | null,
  canGoBackFallback: boolean,
): NavigationAvailabilitySnapshot => {
  const canGoBack = navigation?.canGoBack ?? canGoBackFallback;
  const canGoForward = navigation?.canGoForward ?? false;

  if (canGoBack && canGoForward) {
    return NAVIGATION_BACK_AND_FORWARD;
  }

  if (canGoBack) {
    return NAVIGATION_BACK_ONLY;
  }

  if (canGoForward) {
    return NAVIGATION_FORWARD_ONLY;
  }

  return NAVIGATION_NEITHER;
};

const subscribeToNavigationAvailability = (
  onStoreChange: () => void,
  subscribeToRouterHistory: (listener: () => void) => () => void,
) => {
  const navigation = getNavigationApi();

  if (navigation !== null) {
    navigation.addEventListener("currententrychange", onStoreChange);

    return () => {
      navigation.removeEventListener("currententrychange", onStoreChange);
    };
  }

  return subscribeToRouterHistory(onStoreChange);
};

const getNavigationAvailabilitySnapshot = (
  canGoBackFallback: boolean,
): NavigationAvailabilitySnapshot =>
  readNavigationAvailabilitySnapshot(getNavigationApi(), canGoBackFallback);

const getServerNavigationAvailabilitySnapshot = (): NavigationAvailabilitySnapshot =>
  NAVIGATION_NEITHER;

const useNavigationAvailability = () => {
  const router = useRouter();
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      subscribeToNavigationAvailability(onStoreChange, (listener) =>
        router.history.subscribe(() => {
          listener();
        }),
      ),
    [router],
  );
  const getSnapshot = useCallback(
    () => getNavigationAvailabilitySnapshot(router.history.canGoBack()),
    [router],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerNavigationAvailabilitySnapshot,
  );

  return {
    canGoBack: snapshot === NAVIGATION_BACK_ONLY || snapshot === NAVIGATION_BACK_AND_FORWARD,
    canGoForward: snapshot === NAVIGATION_FORWARD_ONLY || snapshot === NAVIGATION_BACK_AND_FORWARD,
  };
};

export { readNavigationAvailabilitySnapshot, useNavigationAvailability };
