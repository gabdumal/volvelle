/* eslint-disable no-undefined */

import { useSyncExternalStore } from "react";

type NavigationApi = EventTarget & {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
};

interface NavigationAvailability {
  canGoBack: boolean;
  canGoForward: boolean;
}

const getNavigationApi = (): NavigationApi | undefined => {
  if (typeof window === "undefined") {
    return undefined;
  }

  return (
    window as Window & {
      navigation?: NavigationApi;
    }
  ).navigation;
};

const subscribeToNavigation = (onStoreChange: () => void) => {
  const navigation = getNavigationApi();

  if (!navigation) {
    return () => undefined;
  }

  navigation.addEventListener("currententrychange", onStoreChange);

  return () => {
    navigation.removeEventListener("currententrychange", onStoreChange);
  };
};

const getCanGoBackSnapshot = () =>
  getNavigationApi()?.canGoBack ?? true;

const getCanGoForwardSnapshot = () =>
  getNavigationApi()?.canGoForward ?? true;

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

  return {
    canGoBack,
    canGoForward,
  };
};

export { useNavigationAvailability };
