import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProviderForDevInvokeTransport } from "@/app/composition/provider-for-dev-invoke-transport";
import { ProviderForSimulationDataChanges } from "@/app/composition/provider-for-simulation-data-changes";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";

const { listenMock } = vi.hoisted(() => ({
  listenMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: listenMock,
}));

vi.mock("@/shared/diagnostics/report-error", () => ({
  reportError: vi.fn(),
}));

const URL_OF_DEV_INVOKE = "http://localhost:3030";
const URL_OF_READINESS_METADATA = `${URL_OF_DEV_INVOKE}/metadata`;
const STATUS_OF_SUCCESSFUL_RESPONSE = 200;
const COUNT_OF_PROMISES_TO_FLUSH = 5;
const COUNT_OF_ONE_INITIALIZATION = 1;
const COUNT_OF_NO_PENDING_LISTENERS = 0;
const COUNT_OF_TWO_REQUESTS = 2;
const COUNT_OF_THREE_REQUESTS = 3;
const COUNT_OF_TWO_EVENT_LISTENERS = 2;
const COUNT_OF_FOUR_EVENT_LISTENERS = 4;
const MILLISECONDS_BETWEEN_READINESS_CHECKS = 3_000;
const MILLISECONDS_BEFORE_READINESS_TIMEOUT = 2_000;
const MILLISECONDS_BEFORE_FIRST_RETRY = 250;

interface ResponseOfReadinessMetadata {
  json: () => Promise<unknown>;
  ok: boolean;
  status: number;
}

type FetchOfReadinessMetadata = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<ResponseOfReadinessMetadata>;

const createResponse = (hasWebview: boolean): ResponseOfReadinessMetadata => ({
  json: async () => await Promise.resolve({ webviews: hasWebview ? ["main"] : [], window: "main" }),
  ok: true,
  status: STATUS_OF_SUCCESSFUL_RESPONSE,
});

const createSuccessfulResponse = (): ResponseOfReadinessMetadata => createResponse(true);
const createResponseWithoutAvailableWebview = (): ResponseOfReadinessMetadata =>
  createResponse(false);

const flushPromises = async (): Promise<void> => {
  await act(async () => {
    await Promise.all(
      Array.from({ length: COUNT_OF_PROMISES_TO_FLUSH }, async () => {
        await Promise.resolve();
      }),
    );
  });
};

const createInitializeDevInvokeMock = () =>
  vi.fn<() => Promise<void>>().mockImplementation(async () => {
    await Promise.resolve();
  });

const renderProvider = (initializeDevInvoke = createInitializeDevInvokeMock()) =>
  render(
    <ProviderForDevInvokeTransport
      enabled
      initializeDevInvoke={initializeDevInvoke}
      url={URL_OF_DEV_INVOKE}
    >
      <div>Application content</div>
    </ProviderForDevInvokeTransport>,
  );

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("ProviderForDevInvokeTransport", () => {
  it("gates application content until the metadata handshake succeeds", async () => {
    const readinessRequest = {
      resolve: null as ((response: ResponseOfReadinessMetadata) => void) | null,
    };
    const fetchMock = vi.fn<FetchOfReadinessMetadata>(
      async () =>
        await new Promise<ResponseOfReadinessMetadata>((resolve) => {
          readinessRequest.resolve = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const initializeDevInvoke = createInitializeDevInvokeMock();

    const { unmount } = renderProvider(initializeDevInvoke);

    expect(screen.queryByText("Application content")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Waiting for the local application bridge",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      URL_OF_READINESS_METADATA,
      expect.objectContaining({
        cache: "no-store",
        headers: { Accept: "application/json" },
        method: "GET",
      }),
    );
    const optionsOfReadinessRequest = fetchMock.mock.calls[0]?.[1];
    const signalOfReadinessRequest = optionsOfReadinessRequest?.signal;
    expect(signalOfReadinessRequest).toBeInstanceOf(AbortSignal);
    if (signalOfReadinessRequest instanceof AbortSignal) {
      expect(signalOfReadinessRequest.aborted).toBe(false);
    }
    expect(initializeDevInvoke).not.toHaveBeenCalled();

    act(() => {
      readinessRequest.resolve?.(createSuccessfulResponse());
    });
    await flushPromises();

    expect(initializeDevInvoke).toHaveBeenCalledTimes(COUNT_OF_ONE_INITIALIZATION);
    expect(screen.getByText("Application content")).toBeInTheDocument();
    unmount();
  });

  it("aborts an outstanding readiness request when the transport provider unmounts", async () => {
    const readinessRequest = {
      resolve: null as ((response: ResponseOfReadinessMetadata) => void) | null,
      signal: null as AbortSignal | null,
    };
    const fetchMock = vi.fn<FetchOfReadinessMetadata>(
      async (_input, init) =>
        await new Promise<ResponseOfReadinessMetadata>((resolve) => {
          readinessRequest.resolve = resolve;
          readinessRequest.signal = init?.signal ?? null;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const initializeDevInvoke = createInitializeDevInvokeMock();

    const { unmount } = renderProvider(initializeDevInvoke);
    expect(readinessRequest.signal?.aborted).toBe(false);

    unmount();

    expect(readinessRequest.signal?.aborted).toBe(true);
    act(() => {
      readinessRequest.resolve?.(createSuccessfulResponse());
    });
    await flushPromises();
    expect(initializeDevInvoke).not.toHaveBeenCalled();
  });

  it("waits for the Tauri webview after the HTTP server starts", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn<FetchOfReadinessMetadata>()
      .mockResolvedValueOnce(createResponseWithoutAvailableWebview())
      .mockResolvedValueOnce(createSuccessfulResponse());
    vi.stubGlobal("fetch", fetchMock);
    const initializeDevInvoke = createInitializeDevInvokeMock();
    const { unmount } = renderProvider(initializeDevInvoke);

    await flushPromises();

    expect(screen.queryByText("Application content")).not.toBeInTheDocument();
    expect(initializeDevInvoke).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BEFORE_FIRST_RETRY);
    });

    expect(fetchMock).toHaveBeenCalledTimes(COUNT_OF_TWO_REQUESTS);
    expect(initializeDevInvoke).toHaveBeenCalledTimes(COUNT_OF_ONE_INITIALIZATION);
    expect(screen.getByText("Application content")).toBeInTheDocument();
    unmount();
  });

  it("retries when the readiness endpoint stops responding", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn<FetchOfReadinessMetadata>()
      .mockImplementationOnce(
        async (_input, init) =>
          await new Promise<ResponseOfReadinessMetadata>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new Error("The readiness request timed out."));
            });
          }),
      )
      .mockResolvedValueOnce(createSuccessfulResponse());
    vi.stubGlobal("fetch", fetchMock);
    const initializeDevInvoke = createInitializeDevInvokeMock();

    const { unmount } = renderProvider(initializeDevInvoke);
    await flushPromises();

    expect(initializeDevInvoke).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BEFORE_READINESS_TIMEOUT);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BEFORE_FIRST_RETRY);
    });

    expect(fetchMock).toHaveBeenCalledTimes(COUNT_OF_TWO_REQUESTS);
    expect(initializeDevInvoke).toHaveBeenCalledTimes(COUNT_OF_ONE_INITIALIZATION);
    expect(screen.getByText("Application content")).toBeInTheDocument();
    unmount();
  });

  it("retries initial transport establishment with bounded backoff", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn<FetchOfReadinessMetadata>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(createSuccessfulResponse());
    vi.stubGlobal("fetch", fetchMock);
    const initializeDevInvoke = createInitializeDevInvokeMock();

    const { unmount } = renderProvider(initializeDevInvoke);
    await flushPromises();

    expect(screen.queryByText("Application content")).not.toBeInTheDocument();
    expect(initializeDevInvoke).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BEFORE_FIRST_RETRY);
    });

    expect(fetchMock).toHaveBeenCalledTimes(COUNT_OF_TWO_REQUESTS);
    expect(initializeDevInvoke).toHaveBeenCalledTimes(COUNT_OF_ONE_INITIALIZATION);
    expect(screen.getByText("Application content")).toBeInTheDocument();
    unmount();
  });

  it("keeps application content mounted while a periodic readiness check succeeds", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn<FetchOfReadinessMetadata>()
      .mockResolvedValue(createSuccessfulResponse());
    vi.stubGlobal("fetch", fetchMock);
    const initializeDevInvoke = createInitializeDevInvokeMock();
    const { unmount } = renderProvider(initializeDevInvoke);

    await flushPromises();
    expect(screen.getByText("Application content")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BETWEEN_READINESS_CHECKS);
    });

    expect(fetchMock).toHaveBeenCalledTimes(COUNT_OF_TWO_REQUESTS);
    expect(screen.getByText("Application content")).toBeInTheDocument();
    expect(initializeDevInvoke).toHaveBeenCalledTimes(COUNT_OF_ONE_INITIALIZATION);
    unmount();
  });

  it("unmounts application content on disconnect and restores it after reconnection", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn<FetchOfReadinessMetadata>()
      .mockResolvedValueOnce(createSuccessfulResponse())
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(createSuccessfulResponse());
    vi.stubGlobal("fetch", fetchMock);
    const initializeDevInvoke = createInitializeDevInvokeMock();
    const { unmount } = renderProvider(initializeDevInvoke);

    await flushPromises();
    expect(screen.getByText("Application content")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BETWEEN_READINESS_CHECKS);
    });

    expect(screen.queryByText("Application content")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "The local application bridge is unavailable",
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BEFORE_FIRST_RETRY);
    });

    expect(screen.getByText("Application content")).toBeInTheDocument();
    expect(initializeDevInvoke).toHaveBeenCalledTimes(COUNT_OF_ONE_INITIALIZATION);
    expect(fetchMock).toHaveBeenCalledTimes(COUNT_OF_THREE_REQUESTS);

    unmount();
  });

  it("re-registers Simulation listeners and reconciles data after bridge recovery", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn<FetchOfReadinessMetadata>()
      .mockResolvedValueOnce(createSuccessfulResponse())
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(createSuccessfulResponse());
    vi.stubGlobal("fetch", fetchMock);

    const countOfStoppedEventListeners = { value: COUNT_OF_NO_PENDING_LISTENERS };
    listenMock.mockImplementation(
      async () =>
        await Promise.resolve(() => {
          countOfStoppedEventListeners.value += COUNT_OF_ONE_INITIALIZATION;
        }),
    );

    const queryClient = new QueryClient();
    queryClient.setQueryData(keysOfSimulation.queue(), []);
    const initializeDevInvoke = createInitializeDevInvokeMock();
    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <ProviderForDevInvokeTransport
          enabled
          initializeDevInvoke={initializeDevInvoke}
          url={URL_OF_DEV_INVOKE}
        >
          <ProviderForSimulationDataChanges>
            <div>Application content</div>
          </ProviderForSimulationDataChanges>
        </ProviderForDevInvokeTransport>
      </QueryClientProvider>,
    );

    await flushPromises();
    expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_TWO_EVENT_LISTENERS);
    await flushPromises();
    expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);

    queryClient.setQueryData(keysOfSimulation.queue(), []);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BETWEEN_READINESS_CHECKS);
    });

    expect(countOfStoppedEventListeners.value).toBe(COUNT_OF_TWO_EVENT_LISTENERS);
    expect(screen.queryByText("Application content")).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BEFORE_FIRST_RETRY);
    });
    await flushPromises();

    expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_FOUR_EVENT_LISTENERS);
    expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);
    expect(screen.getByText("Application content")).toBeInTheDocument();

    unmount();
    expect(countOfStoppedEventListeners.value).toBe(COUNT_OF_FOUR_EVENT_LISTENERS);
    queryClient.clear();
  });

  it("does not start headless transport checks when disabled for native Tauri mode", () => {
    const fetchMock = vi.fn<FetchOfReadinessMetadata>();
    vi.stubGlobal("fetch", fetchMock);
    const initializeDevInvoke = vi.fn<() => Promise<void>>();

    render(
      <ProviderForDevInvokeTransport enabled={false} initializeDevInvoke={initializeDevInvoke}>
        <div>Application content</div>
      </ProviderForDevInvokeTransport>,
    );

    expect(screen.getByText("Application content")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(initializeDevInvoke).not.toHaveBeenCalled();
  });
});
