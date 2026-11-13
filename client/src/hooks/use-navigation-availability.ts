import { useEffect, useState } from "react";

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
    // eslint-disable-next-line no-undefined
    return undefined;
  }

  return (
    window as Window & {
      navigation?: NavigationApi;
    }
  ).navigation;
};

const getAvailability = (): NavigationAvailability => {
  const navigation = getNavigationApi();

  if (typeof navigation === "undefined") {
    return {
      canGoBack: true,
      canGoForward: true,
    };
  }

  return {
    canGoBack: navigation.canGoBack,
    canGoForward: navigation.canGoForward,
  };
};

const useNavigationAvailability = () => {
  const [availability, setAvailability] =
    useState<NavigationAvailability>(getAvailability);

  useEffect(() => {
    const navigation = getNavigationApi();

    if (!navigation) {
      return;
    }

    const updateAvailability = () => {
      setAvailability({
        canGoBack: navigation.canGoBack,
        canGoForward: navigation.canGoForward,
      });
    };

    updateAvailability();

    navigation.addEventListener("currententrychange", updateAvailability);

    // eslint-disable-next-line consistent-return
    return () => {
      navigation.removeEventListener("currententrychange", updateAvailability);
    };
  }, []);

  return availability;
};

export { useNavigationAvailability };
