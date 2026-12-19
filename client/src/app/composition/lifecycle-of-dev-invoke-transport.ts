import { reportError } from "@/shared/diagnostics/report-error";

const DEFAULT_URL_OF_DEV_INVOKE = "http://localhost:3030";
const COUNT_OF_ZERO = 0;
const COUNT_OF_ONE = 1;
const MILLISECONDS_BETWEEN_READINESS_CHECKS = 3_000;
const MILLISECONDS_BEFORE_READINESS_TIMEOUT = 2_000;
const MILLISECONDS_BEFORE_FIRST_RETRY = 250;
const MILLISECONDS_BEFORE_SECOND_RETRY = 500;
const MILLISECONDS_BEFORE_THIRD_RETRY = 1_000;
const MILLISECONDS_BEFORE_FOURTH_RETRY = 2_000;
const MILLISECONDS_BEFORE_FIFTH_RETRY = 5_000;
const RETRY_DELAYS_IN_MILLISECONDS = [
  MILLISECONDS_BEFORE_FIRST_RETRY,
  MILLISECONDS_BEFORE_SECOND_RETRY,
  MILLISECONDS_BEFORE_THIRD_RETRY,
  MILLISECONDS_BEFORE_FOURTH_RETRY,
  MILLISECONDS_BEFORE_FIFTH_RETRY,
] as const;

type StatusOfDevInvokeTransport = "connecting" | "disconnected" | "ready" | "reconnecting";

interface OptionsOfDevInvokeTransportLifecycle {
  initializeDevInvoke: () => Promise<void>;
  onStatusChange: (status: StatusOfDevInvokeTransport) => void;
  url: string;
}

const getUrlOfReadinessMetadata = (url: string): string =>
  new URL("metadata", `${url.replace(/\/+$/u, "")}/`).toString();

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

class LifecycleOfDevInvokeTransport {
  private activeRequest: AbortController | null = null;
  private countOfFailedAttempts = COUNT_OF_ZERO;
  private hasBeenReady = false;
  private hasInitializedDevInvoke = false;
  private hasReportedDisconnection = false;
  private isDisconnected = false;
  private isStopped = false;
  private scheduledCheck: ReturnType<typeof setTimeout> | null = null;
  private readonly options: OptionsOfDevInvokeTransportLifecycle;
  private readonly urlOfReadinessMetadata: string;

  public constructor(options: OptionsOfDevInvokeTransportLifecycle) {
    this.options = options;
    this.urlOfReadinessMetadata = getUrlOfReadinessMetadata(options.url);
  }

  public start(): () => void {
    this.checkReadiness().catch(() => {
      // Readiness failures are handled by the lifecycle and its retry schedule.
    });
    return () => {
      this.stop();
    };
  }

  private isLifecycleStopped(): boolean {
    return this.isStopped;
  }

  private scheduleCheck(delay: number): void {
    this.scheduledCheck = setTimeout(() => {
      this.scheduledCheck = null;
      this.checkReadiness().catch(() => {
        // Readiness failures are handled by the lifecycle and its retry schedule.
      });
    }, delay);
  }

  private scheduleRetry(): void {
    const indexOfRetryDelay = Math.min(
      this.countOfFailedAttempts,
      RETRY_DELAYS_IN_MILLISECONDS.length - COUNT_OF_ONE,
    );
    const retryDelay = RETRY_DELAYS_IN_MILLISECONDS[indexOfRetryDelay];
    this.countOfFailedAttempts += COUNT_OF_ONE;
    this.scheduleCheck(retryDelay);
  }

  private reportDisconnection(error: unknown): void {
    if (this.hasReportedDisconnection) {
      return;
    }

    reportError(error, {
      boundary: "dev-invoke-transport",
      component: "ProviderForDevInvokeTransport",
      feature: "development",
      operation: "readinessHandshake",
      resource: this.urlOfReadinessMetadata,
    });
    this.hasReportedDisconnection = true;
  }

  private handleReadinessFailure(error: unknown): void {
    if (this.isLifecycleStopped()) {
      return;
    }

    if (this.hasBeenReady) {
      this.isDisconnected = true;
      this.options.onStatusChange("disconnected");
      this.reportDisconnection(error);
    } else {
      this.options.onStatusChange("connecting");
    }
    this.scheduleRetry();
  }

  private handleReadinessSuccess(): void {
    this.hasBeenReady = true;
    this.isDisconnected = false;
    this.hasReportedDisconnection = false;
    this.countOfFailedAttempts = COUNT_OF_ZERO;
    this.options.onStatusChange("ready");
    this.scheduleCheck(MILLISECONDS_BETWEEN_READINESS_CHECKS);
  }

  private async establishReadiness(request: AbortController): Promise<void> {
    const response = await fetch(this.urlOfReadinessMetadata, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      method: "GET",
      signal: request.signal,
    });

    if (this.isLifecycleStopped()) {
      return;
    }
    if (!response.ok) {
      this.handleReadinessFailure(
        new Error(`Dev-invoke readiness request failed with HTTP ${response.status}.`),
      );
      return;
    }

    const metadata: unknown = await response.json();
    if (this.isLifecycleStopped()) {
      return;
    }
    if (!hasAvailableWebview(metadata)) {
      this.handleReadinessFailure(
        new Error("Dev-invoke metadata does not include an available webview."),
      );
      return;
    }

    if (!this.hasInitializedDevInvoke) {
      await this.options.initializeDevInvoke();
      if (this.isLifecycleStopped()) {
        return;
      }
      this.hasInitializedDevInvoke = true;
    }

    this.handleReadinessSuccess();
  }

  private async checkReadiness(): Promise<void> {
    if (this.isLifecycleStopped()) {
      return;
    }
    if (this.isDisconnected) {
      this.options.onStatusChange("reconnecting");
    }

    const request = new AbortController();
    this.activeRequest = request;
    const readinessTimeout = setTimeout(() => {
      request.abort();
    }, MILLISECONDS_BEFORE_READINESS_TIMEOUT);

    try {
      await this.establishReadiness(request);
    } catch (error) {
      this.handleReadinessFailure(error);
    } finally {
      clearTimeout(readinessTimeout);
      if (this.activeRequest === request) {
        this.activeRequest = null;
      }
    }
  }

  private stop(): void {
    this.isStopped = true;
    if (this.scheduledCheck !== null) {
      clearTimeout(this.scheduledCheck);
      this.scheduledCheck = null;
    }
    this.activeRequest?.abort();
  }
}

export { DEFAULT_URL_OF_DEV_INVOKE, LifecycleOfDevInvokeTransport };
