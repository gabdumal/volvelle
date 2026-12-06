import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import CONFIGURATION_OF_DEVELOPMENT_SCENARIOS from "@/app/composition/scenarios.example";
import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import {
  keysOfSimulation,
  queriesOfSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";
import {
  QUEUED_SIMULATION,
  QUEUED_SIMULATIONS,
  SIMULATION,
  SIMULATION_QUEUE_STATUS_ACTIVE,
  SUMMARY_OF_SIMULATION,
} from "@/features/simulations/development/fixtures-of-simulation";
import { Route } from "@/routes/simulations/queue/route";
import { initializeDevelopmentOverrides as initializeRuntime } from "@/shared/development/runtime-of-development-overrides";

const COUNT_OF_PRIMARY_QUEUE_QUERIES = 2;
const COUNT_OF_PRIMARY_QUEUE_SKELETONS = 2;
const COUNT_OF_FAILURES_FOR_RETRIED_QUERY = 2;
const COUNT_OF_FAILURES_BEFORE_RETRY = 1;
const COUNT_OF_ACTIVE_QUERY_SKELETONS = 1;
const STALE_TIME_IMMEDIATELY = 0;
const EXPECTED_ERROR_COUNT_AFTER_RETRY =
  COUNT_OF_PRIMARY_QUEUE_QUERIES * COUNT_OF_FAILURES_FOR_RETRIED_QUERY;

type IdOfScenario = keyof typeof CONFIGURATION_OF_DEVELOPMENT_SCENARIOS.scenarios;
interface OptionsOfRenderingQueue {
  onQueryError?: () => unknown;
  seed?: (queryClient: QueryClient) => void;
}

const queryClients = new Set<QueryClient>();

const createQueryClient = (onQueryError?: () => unknown): QueryClient => {
  const queryCache = new QueryCache(
    typeof onQueryError === "function"
      ? {
          onError: () => {
            onQueryError();
          },
        }
      : {},
  );

  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: false,
        staleTime: STALE_TIME_IMMEDIATELY,
      },
    },
    queryCache,
  });
};

const disableQueuePollingForComponentTest = (): void => {
  const originalQueue = queriesOfSimulation.queue;
  const originalQueueStatus = queriesOfSimulation.queueStatus;
  const originalDetail = queriesOfSimulation.detail;
  const originalSummary = queriesOfSimulation.summary;

  vi.spyOn(queriesOfSimulation, "queue").mockImplementation(() => ({
    ...originalQueue(),
    refetchInterval: false,
  }));
  vi.spyOn(queriesOfSimulation, "queueStatus").mockImplementation(() => ({
    ...originalQueueStatus(),
    refetchInterval: false,
  }));
  vi.spyOn(queriesOfSimulation, "detail").mockImplementation((idOfSimulation) => ({
    ...originalDetail(idOfSimulation),
    refetchInterval: false,
  }));
  vi.spyOn(queriesOfSimulation, "summary").mockImplementation((idOfSimulation, isPolling) => ({
    ...originalSummary(idOfSimulation, isPolling),
    refetchInterval: false,
  }));
};

const renderQueueScenario = async (
  idOfScenario: IdOfScenario,
  options: OptionsOfRenderingQueue = {},
) => {
  const queryClient = createQueryClient(options.onQueryError);
  queryClients.add(queryClient);
  options.seed?.(queryClient);
  initializeRuntime({
    configuration: {
      activeScenario: idOfScenario,
      scenarios: CONFIGURATION_OF_DEVELOPMENT_SCENARIOS.scenarios,
    },
    isDevelopment: true,
    schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
  });
  disableQueuePollingForComponentTest();

  const Component = Route.options.component;
  if (typeof Component !== "function") {
    throw new Error("The simulations queue route must define a component.");
  }

  const result: { view: ReturnType<typeof render> | null } = { view: null };
  await act(async () => {
    result.view = render(
      <QueryClientProvider client={queryClient}>
        <Suspense fallback={null}>
          <Component />
        </Suspense>
      </QueryClientProvider>,
    );
    await Promise.resolve();
  });

  if (result.view === null) {
    throw new Error("The simulations queue screen could not be rendered.");
  }

  return { ...result.view, queryClient };
};

afterEach(() => {
  for (const queryClient of queryClients) {
    queryClient.clear();
  }
  queryClients.clear();
  initializeRuntime({
    configuration: CONFIGURATION_OF_DEVELOPMENT_SCENARIOS,
    isDevelopment: true,
    schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
  });
  vi.restoreAllMocks();
});

describe("OverviewOfSimulationQueue", () => {
  it("renders independent skeletons while both primary queue queries are pending", async () => {
    await renderQueueScenario("queue:initial-loading");

    await waitFor(() => {
      expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(
        COUNT_OF_PRIMARY_QUEUE_SKELETONS,
      );
      expect(screen.getByText("Waiting queue")).toBeInTheDocument();
    });
    expect(screen.queryByText("No active simulation")).not.toBeInTheDocument();
  });

  it("renders both empty states when the queue is idle", async () => {
    await renderQueueScenario("queue:idle");

    await waitFor(() => {
      expect(screen.getByText("No active simulation")).toBeInTheDocument();
      expect(screen.getByText("The waiting queue is empty")).toBeInTheDocument();
      expect(screen.getByText("0 / 2 slots occupied")).toBeInTheDocument();
    });
  });

  it("renders an active simulation when no simulations are waiting", async () => {
    await renderQueueScenario("queue:active");

    expect(await screen.findByText(SIMULATION.name)).toBeInTheDocument();
    expect(await screen.findByText("Trial progress")).toBeInTheDocument();
    expect(screen.getByText("The waiting queue is empty")).toBeInTheDocument();
    expect(screen.queryByText("No active simulation")).not.toBeInTheDocument();
  });

  it("renders queued simulations without an active simulation", async () => {
    await renderQueueScenario("queue:waiting");

    expect(await screen.findByText("No active simulation")).toBeInTheDocument();
    expect(screen.getByText(QUEUED_SIMULATION.name)).toBeInTheDocument();
    expect(screen.queryByText("The waiting queue is empty")).not.toBeInTheDocument();
  });

  it("renders active progress alongside waiting simulations", async () => {
    await renderQueueScenario("queue:active-with-waiting");

    expect(await screen.findByText("Active simulation")).toBeInTheDocument();
    expect(screen.getByText(SIMULATION.name)).toBeInTheDocument();
    expect(await screen.findByText("Trial progress")).toBeInTheDocument();
    expect(screen.getByText(QUEUED_SIMULATION.name)).toBeInTheDocument();
    expect(screen.queryByText("No active simulation")).not.toBeInTheDocument();
  });

  it("keeps waiting-queue data visible when queue status fails", async () => {
    await renderQueueScenario("queue:status-error");

    expect(await screen.findByText("Queue status unavailable")).toBeInTheDocument();
    expect(screen.getByText(QUEUED_SIMULATION.name)).toBeInTheDocument();
    expect(screen.queryByText("Worker-pool utilization")).not.toBeInTheDocument();
  });

  it("keeps queue status visible when the waiting queue fails", async () => {
    await renderQueueScenario("queue:waiting-error");

    expect(await screen.findByText("Waiting queue unavailable")).toBeInTheDocument();
    expect(screen.getByText("Worker-pool utilization")).toBeInTheDocument();
    expect(screen.getByText("No active simulation")).toBeInTheDocument();
    expect(screen.getByText("1 queued")).toBeInTheDocument();
  });

  it("shows the full queue error state when both primary queries fail initially", async () => {
    await renderQueueScenario("queue:both-errors");

    expect(await screen.findByText("Simulation queue could not be loaded")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("Waiting queue")).not.toBeInTheDocument();
  });

  it("retries both primary queries from the full queue error state", async () => {
    const onQueryError = vi.fn();
    await renderQueueScenario("queue:both-errors", { onQueryError });

    await screen.findByText("Simulation queue could not be loaded");
    expect(onQueryError).toHaveBeenCalledTimes(COUNT_OF_PRIMARY_QUEUE_QUERIES);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(onQueryError).toHaveBeenCalledTimes(EXPECTED_ERROR_COUNT_AFTER_RETRY);
    });
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("reports and retries an active-detail failure without hiding queue information", async () => {
    const onQueryError = vi.fn();
    await renderQueueScenario("queue:active-detail-error", { onQueryError });

    expect(await screen.findByText("Active simulation unavailable")).toBeInTheDocument();
    expect(screen.getByText("Worker-pool utilization")).toBeInTheDocument();
    expect(screen.getByText("The waiting queue is empty")).toBeInTheDocument();
    expect(screen.queryByText(SIMULATION.name)).not.toBeInTheDocument();
    expect(onQueryError).toHaveBeenCalledTimes(COUNT_OF_FAILURES_BEFORE_RETRY);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(onQueryError).toHaveBeenCalledTimes(COUNT_OF_FAILURES_FOR_RETRIED_QUERY);
    });
  });

  it("renders the active-detail skeleton while its query is pending", async () => {
    await renderQueueScenario("queue:active-detail-pending");

    expect(await screen.findByText("Worker-pool utilization")).toBeInTheDocument();
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(
      COUNT_OF_ACTIVE_QUERY_SKELETONS,
    );
    expect(screen.queryByText(SIMULATION.name)).not.toBeInTheDocument();
  });

  it("reports and retries a summary failure inside the active simulation card", async () => {
    const onQueryError = vi.fn();
    await renderQueueScenario("queue:active-summary-error", { onQueryError });

    expect(await screen.findByText(SIMULATION.name)).toBeInTheDocument();
    expect(await screen.findByText("Trial progress unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Trial progress")).not.toBeInTheDocument();
    expect(onQueryError).toHaveBeenCalledTimes(COUNT_OF_FAILURES_BEFORE_RETRY);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(onQueryError).toHaveBeenCalledTimes(COUNT_OF_FAILURES_FOR_RETRIED_QUERY);
    });
  });

  it("renders summary loading feedback after the active simulation loads", async () => {
    await renderQueueScenario("queue:active-summary-pending");

    expect(await screen.findByText(SIMULATION.name)).toBeInTheDocument();
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(
      COUNT_OF_ACTIVE_QUERY_SKELETONS,
    );
    expect(screen.queryByText("Trial progress")).not.toBeInTheDocument();
  });

  it("keeps cached queue status visible after a failed refresh", async () => {
    await renderQueueScenario("queue:status-error", {
      seed: (queryClient) => {
        queryClient.setQueryData(keysOfSimulation.queueStatus(), SIMULATION_QUEUE_STATUS_ACTIVE);
      },
    });

    expect(await screen.findByText("Showing previously loaded information")).toBeInTheDocument();
    expect(screen.getByText("Worker-pool utilization")).toBeInTheDocument();
    expect(screen.getByText("1 / 2 slots occupied")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry refresh" })).toBeInTheDocument();
    expect(screen.queryByText("Queue status unavailable")).not.toBeInTheDocument();
  });

  it("keeps cached waiting simulations visible after a failed refresh", async () => {
    await renderQueueScenario("queue:waiting-error", {
      seed: (queryClient) => {
        queryClient.setQueryData(keysOfSimulation.queue(), QUEUED_SIMULATIONS);
      },
    });

    expect(await screen.findByText("Showing previously loaded information")).toBeInTheDocument();
    expect(screen.getByText(QUEUED_SIMULATION.name)).toBeInTheDocument();
    expect(screen.getByText("Worker-pool utilization")).toBeInTheDocument();
    expect(screen.getByText("1 queued")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry refresh" })).toBeInTheDocument();
    expect(screen.queryByText("Waiting queue unavailable")).not.toBeInTheDocument();
  });

  it("keeps cached active-simulation details visible after a failed refresh", async () => {
    await renderQueueScenario("queue:active-detail-error", {
      seed: (queryClient) => {
        queryClient.setQueryData(keysOfSimulation.detail(SIMULATION.id), SIMULATION);
      },
    });

    expect(await screen.findByText("Showing previously loaded information")).toBeInTheDocument();
    expect(screen.getByText(SIMULATION.name)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry refresh" })).toBeInTheDocument();
    expect(screen.queryByText("Active simulation unavailable")).not.toBeInTheDocument();
  });

  it("keeps cached trial progress visible after a failed refresh", async () => {
    await renderQueueScenario("queue:active-summary-error", {
      seed: (queryClient) => {
        queryClient.setQueryData(keysOfSimulation.summary(SIMULATION.id), SUMMARY_OF_SIMULATION);
      },
    });

    expect(await screen.findByText("Showing previously loaded information")).toBeInTheDocument();
    expect(screen.getByText(SIMULATION.name)).toBeInTheDocument();
    expect(screen.getByText("Trial progress")).toBeInTheDocument();
    expect(screen.getByText("1 / 5 resolved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry refresh" })).toBeInTheDocument();
    expect(screen.queryByText("Trial progress unavailable")).not.toBeInTheDocument();
  });

  it("does not render an active simulation when queue status says the slot is idle", async () => {
    await renderQueueScenario("queue:idle");

    expect(await screen.findByText("No active simulation")).toBeInTheDocument();
    expect(screen.queryByText("Active simulation")).not.toBeInTheDocument();
  });

  it("keeps the queue's empty state when there are no queued records", async () => {
    await renderQueueScenario("queue:idle");

    expect(await screen.findByText("The waiting queue is empty")).toBeInTheDocument();
    expect(screen.queryByText(QUEUED_SIMULATION.name)).not.toBeInTheDocument();
  });
});
