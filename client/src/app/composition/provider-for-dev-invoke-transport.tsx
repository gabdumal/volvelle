import { type ReactNode, useEffect, useState } from "react";

import {
  DEFAULT_URL_OF_DEV_INVOKE,
  LifecycleOfDevInvokeTransport,
} from "@/app/composition/lifecycle-of-dev-invoke-transport";
import { Spinner } from "@/shared/components/ui/spinner";

interface PropsOfProviderForDevInvokeTransport {
  children: ReactNode;
  enabled: boolean;
  initializeDevInvoke: () => Promise<void>;
  url?: string;
}

type StatusOfDevInvokeTransport = "connecting" | "disconnected" | "ready" | "reconnecting";

const ProviderForDevInvokeTransport = ({
  children,
  enabled,
  initializeDevInvoke,
  url = DEFAULT_URL_OF_DEV_INVOKE,
}: PropsOfProviderForDevInvokeTransport): ReactNode => {
  const [status, setStatus] = useState<StatusOfDevInvokeTransport>("connecting");

  useEffect(() => {
    let stopLifecycle: (() => void) | null = null;

    if (enabled) {
      const lifecycle = new LifecycleOfDevInvokeTransport({
        initializeDevInvoke,
        onStatusChange: setStatus,
        url,
      });
      stopLifecycle = lifecycle.start();
    }

    return () => {
      if (stopLifecycle !== null) {
        stopLifecycle();
      }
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
