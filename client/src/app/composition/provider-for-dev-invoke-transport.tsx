import { type ReactNode, useEffect, useState } from "react";

import { Spinner } from "@/shared/components/ui/spinner";
import { reportError } from "@/shared/diagnostics/report-error";

const DEFAULT_URL_OF_DEV_INVOKE = "http://localhost:3030";
const MILLISECONDS_BETWEEN_READINESS_CHECKS = 3_000;
const MILLISECONDS_BEFORE_READINESS_TIMEOUT = 2_000;
const RETRY_DELAYS_IN_MILLISECONDS = [250, 500, 1_000, 2_000, 5_000] as const;

interface PropsOfProviderForDevInvokeTransport {
  children: ReactNode;
  enabled: boolean;
  initializeDevInvoke: () => Promise<void>;
  url?: string;
}

type StatusOfDevInvokeTransport = "connecting" | "disconnected" | "ready" | "reconnecting";

const getUrlOfReadinessMetadata = (url: string): string =>
  new URL("metadata", `${url.replace(/\/+$/, "")}/`).toString();

// The dev-invoke HTTP server can start before Tauri creates its host webview. A successful
// metadata response is therefore insufficient until the selected webview appears in the list.
const hasAvailableWebview = (metadata: unknown): boolean => {
  if (
    typeof metadata !== "object" ||
    metadata === null ||
    !("window" in metadata) ||
    !("webviews" in metadata)
  ) {
    return false;
  }

  const labelOfWindow = metadata.window;
  const labelsOfWebviews = metadata.webviews;

  return (
    typeof labelOfWindow === "string" &&
    Array.isArray(labelsOfWebviews) &&
    labelsOfWebviews.some((label: unknown) => label === labelOfWindow)
  );
};

const ProviderForDevInvokeTransport = ({
  children,
  enabled,
  initializeDevInvoke,
  url = DEFAULT_URL_OF_DEV_INVOKE,
}: PropsOfProviderForDevInvokeTransport): ReactNode => {
  const [status, setStatus] = useState<StatusOfDevInvokeTransport>(
    enabled ? "connecting" : "ready",
  );

  useEffect(() => {
    if (!enabled) {
      setStatus("ready");
      return;
    }

    let isUnmounted = false;
    let hasBeenReady = false;
    let hasInitializedDevInvoke = false;
    let hasReportedDisconnection = false;
    let isDisconnected = false;
    let countOfFailedAttempts = 0;
    let scheduledCheck: ReturnType<typeof setTimeout> | null = null;
    let activeRequest: AbortController | null = null;

    let checkReadiness: () => Promise<void>;
    let startReadinessCheck: () => void;

    const scheduleCheck = (delay: number): void => {
      scheduledCheck = setTimeout(() => {
        scheduledCheck = null;
        startReadinessCheck();
      }, delay);
    };

    checkReadiness = async (): Promise<void> => {
      if (isUnmounted) {
        return;
      }

      if (isDisconnected) {
        setStatus("reconnecting");
      }

      const request = new AbortController();
      activeRequest = request;
      const readinessTimeout = setTimeout(() => {
        request.abort();
      }, MILLISECONDS_BEFORE_READINESS_TIMEOUT);

      try {
        const response = await fetch(getUrlOfReadinessMetadata(url), {
          cache: "no-store",
          headers: { Accept: "application/json" },
          method: "GET",
          signal: request.signal,
        });

        if (isUnmounted) {
          return;
        }

        if (!response.ok) {
          throw new Error(`Dev-invoke readiness request failed with HTTP ${response.status}.`);
        }

        const metadata: unknown = await response.json();
        if (!hasAvailableWebview(metadata)) {
          throw new Error("Dev-invoke metadata does not include an available webview.");
        }

        if (!hasInitializedDevInvoke) {
          await initializeDevInvoke();
          hasInitializedDevInvoke = true;
        }

        if (isUnmounted) {
          return;
        }

        hasBeenReady = true;
        isDisconnected = false;
        hasReportedDisconnection = false;
        countOfFailedAttempts = 0;
        setStatus("ready");
        scheduleCheck(MILLISECONDS_BETWEEN_READINESS_CHECKS);
      } catch (error) {
        if (isUnmounted) {
          return;
        }

        if (hasBeenReady) {
          isDisconnected = true;
          setStatus("disconnected");
          if (!hasReportedDisconnection) {
            reportError(error, {
              boundary: "dev-invoke-transport",
              component: "ProviderForDevInvokeTransport",
              feature: "development",
              operation: "readinessHandshake",
              resource: getUrlOfReadinessMetadata(url),
            });
            hasReportedDisconnection = true;
          }
        } else {
          setStatus("connecting");
        }

        const retryDelay =
          RETRY_DELAYS_IN_MILLISECONDS[
            Math.min(countOfFailedAttempts, RETRY_DELAYS_IN_MILLISECONDS.length - 1)
          ];
        countOfFailedAttempts += 1;
        scheduleCheck(retryDelay);
      } finally {
        clearTimeout(readinessTimeout);
        if (activeRequest === request) {
          activeRequest = null;
        }
      }
    };

    startReadinessCheck = () => {
      checkReadiness().catch((error: unknown) => {
        reportError(error, {
          boundary: "dev-invoke-transport",
          component: "ProviderForDevInvokeTransport",
          feature: "development",
          operation: "readinessLifecycle",
          resource: getUrlOfReadinessMetadata(url),
        });
      });
    };
    startReadinessCheck();

    return () => {
      isUnmounted = true;
      if (scheduledCheck !== null) {
        clearTimeout(scheduledCheck);
      }
      activeRequest?.abort();
    };
  }, [enabled, initializeDevInvoke, url]);

  if (!enabled || status === "ready") {
    return children;
  }

  const isReconnecting = status === "disconnected" || status === "reconnecting";

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-6 py-12">
      <section className="flex max-w-md flex-col items-center gap-4 text-center">
        <Spinner aria-hidden="true" className="size-7 text-muted-foreground" />
        <div className="space-y-2">
          <h1 className="text-lg font-semibold">
            {isReconnecting ? "Reconnecting to Volvelle" : "Connecting to Volvelle"}
          </h1>
          <p aria-live="polite" className="text-sm text-muted-foreground" role="status">
            {isReconnecting
              ? "The local application bridge is unavailable. Retrying automatically."
              : "Waiting for the local application bridge to become ready."}
          </p>
        </div>
      </section>
    </main>
  );
};

export { DEFAULT_URL_OF_DEV_INVOKE, ProviderForDevInvokeTransport };
export type { PropsOfProviderForDevInvokeTransport };
