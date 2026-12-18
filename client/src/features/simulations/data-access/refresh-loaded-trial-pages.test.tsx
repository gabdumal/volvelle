import {
  type InfiniteData,
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type {
  ResponseOfTrialPage_Serialize,
  TrialInSimulationList_Serialize,
} from "@/shared/api/generated/simulations/commands";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { refreshLoadedTrialPages } from "@/features/simulations/data-access/refresh-loaded-trial-pages";

const ID_OF_SIMULATION = "simulation-refresh-pages";
const OFFSET_OF_FIRST_PAGE = 0;
const OFFSET_OF_SECOND_PAGE = 50;
const OFFSET_OF_THIRD_PAGE = 100;
const OFFSETS_OF_LOADED_PAGES = [
  OFFSET_OF_FIRST_PAGE,
  OFFSET_OF_SECOND_PAGE,
  OFFSET_OF_THIRD_PAGE,
] as const;
const NUMBER_OF_FIRST_TRIAL = 1;
const NUMBER_OF_SECOND_TRIAL = 2;
const NUMBER_OF_FIRST_TRIAL_ON_SECOND_PAGE = 51;
const NUMBER_OF_SECOND_TRIAL_ON_SECOND_PAGE = 52;
const NUMBER_OF_FIRST_TRIAL_ON_THIRD_PAGE = 101;
const OFFSET_AFTER_THIRD_PAGE = 150;

const createTrial = (
  number: number,
  status: TrialInSimulationList_Serialize["status"],
): TrialInSimulationList_Serialize => ({
  countOfMoves: null,
  createdAt: "2026-12-18T00:00:00Z",
  durationInMilliseconds: null,
  finishedAt: null,
  id: `trial-${number}`,
  idOfSimulation: ID_OF_SIMULATION,
  messageOfFailure: null,
  number,
  numberOfWinningPlayer: null,
  startedAt: null,
  status,
  terminationReason: null,
});

const createTrialPage = (
  items: TrialInSimulationList_Serialize[],
  nextOffset: number | null,
): ResponseOfTrialPage_Serialize => ({ items, nextOffset });

const DATA_OF_TRIAL_HISTORY: InfiniteData<ResponseOfTrialPage_Serialize, number> = {
  pageParams: [...OFFSETS_OF_LOADED_PAGES],
  pages: [
    createTrialPage(
      [
        createTrial(NUMBER_OF_FIRST_TRIAL, "running"),
        createTrial(NUMBER_OF_SECOND_TRIAL, "completed"),
      ],
      OFFSET_OF_SECOND_PAGE,
    ),
    createTrialPage(
      [
        createTrial(NUMBER_OF_FIRST_TRIAL_ON_SECOND_PAGE, "completed"),
        createTrial(NUMBER_OF_SECOND_TRIAL_ON_SECOND_PAGE, "pending"),
      ],
      OFFSET_OF_THIRD_PAGE,
    ),
    createTrialPage(
      [createTrial(NUMBER_OF_FIRST_TRIAL_ON_THIRD_PAGE, "pending")],
      OFFSET_AFTER_THIRD_PAGE,
    ),
  ],
};

const queryClients: QueryClient[] = [];

const ObserverOfTrialHistory = () => {
  useInfiniteQuery({
    getNextPageParam: (lastPage) => lastPage.nextOffset,
    initialData: DATA_OF_TRIAL_HISTORY,
    initialPageParam: OFFSET_OF_FIRST_PAGE,
    queryFn: () => createTrialPage([], null),
    queryKey: keysOfSimulation.trials(ID_OF_SIMULATION),
    staleTime: Number.POSITIVE_INFINITY,
  });

  return null;
};

const renderActiveTrialHistory = (queryClient: QueryClient): void => {
  render(
    <QueryClientProvider client={queryClient}>
      <ObserverOfTrialHistory />
    </QueryClientProvider>,
  );
};

const waitForActiveTrialHistory = async (queryClient: QueryClient): Promise<void> => {
  await waitFor(() => {
    expect(
      queryClient
        .getQueryCache()
        .find({ exact: true, queryKey: keysOfSimulation.trials(ID_OF_SIMULATION) })
        ?.isActive(),
    ).toBe(true);
  });
};

afterEach(() => {
  for (const queryClient of queryClients) {
    queryClient.clear();
  }
  queryClients.length = 0;
  vi.restoreAllMocks();
});

describe("refreshLoadedTrialPages", () => {
  it("refreshes running pages and only the earliest loaded page with pending trials", async () => {
    const queryClient = new QueryClient();
    queryClients.push(queryClient);
    const responsesByOffset = new Map<number, ResponseOfTrialPage_Serialize>([
      [
        OFFSET_OF_FIRST_PAGE,
        createTrialPage(
          [
            createTrial(NUMBER_OF_FIRST_TRIAL, "completed"),
            createTrial(NUMBER_OF_SECOND_TRIAL, "completed"),
          ],
          OFFSET_OF_SECOND_PAGE,
        ),
      ],
      [
        OFFSET_OF_SECOND_PAGE,
        createTrialPage(
          [
            createTrial(NUMBER_OF_FIRST_TRIAL_ON_SECOND_PAGE, "completed"),
            createTrial(NUMBER_OF_SECOND_TRIAL_ON_SECOND_PAGE, "running"),
          ],
          OFFSET_OF_THIRD_PAGE,
        ),
      ],
    ]);
    const listTrials = vi
      .spyOn(apiOfSimulation, "listTrials")
      .mockImplementation(async (_idOfSimulation, offset) => {
        if (typeof offset !== "number") {
          throw new Error("Unexpected missing Trial page offset");
        }
        const response = responsesByOffset.get(offset);
        if (typeof response === "undefined") {
          throw new Error(`Unexpected Trial page offset: ${offset}`);
        }
        return await Promise.resolve(response);
      });

    renderActiveTrialHistory(queryClient);
    await waitForActiveTrialHistory(queryClient);
    await refreshLoadedTrialPages(queryClient, ID_OF_SIMULATION);

    expect(listTrials.mock.calls.map(([, offset]) => offset)).toEqual([
      OFFSET_OF_FIRST_PAGE,
      OFFSET_OF_SECOND_PAGE,
    ]);
    const refreshedData = queryClient.getQueryData<
      InfiniteData<ResponseOfTrialPage_Serialize, number>
    >(keysOfSimulation.trials(ID_OF_SIMULATION));
    expect(refreshedData?.pages[0]?.items[0]?.status).toBe("completed");
    expect(refreshedData?.pages[1]?.items[1]?.status).toBe("running");
    expect(refreshedData?.pages[2]).toBe(DATA_OF_TRIAL_HISTORY.pages[2]);
  });

  it("refreshes every loaded page when a Simulation reaches a terminal state", async () => {
    const queryClient = new QueryClient();
    queryClients.push(queryClient);
    const responsesByOffset = new Map<number, ResponseOfTrialPage_Serialize>([
      [
        OFFSET_OF_FIRST_PAGE,
        createTrialPage([createTrial(NUMBER_OF_FIRST_TRIAL, "completed")], OFFSET_OF_SECOND_PAGE),
      ],
      [
        OFFSET_OF_SECOND_PAGE,
        createTrialPage(
          [createTrial(NUMBER_OF_SECOND_TRIAL_ON_SECOND_PAGE, "skipped")],
          OFFSET_OF_THIRD_PAGE,
        ),
      ],
      [
        OFFSET_OF_THIRD_PAGE,
        createTrialPage([createTrial(NUMBER_OF_FIRST_TRIAL_ON_THIRD_PAGE, "skipped")], null),
      ],
    ]);
    const listTrials = vi
      .spyOn(apiOfSimulation, "listTrials")
      .mockImplementation(async (_idOfSimulation, offset) => {
        if (typeof offset !== "number") {
          throw new Error("Unexpected missing Trial page offset");
        }
        const response = responsesByOffset.get(offset);
        if (typeof response === "undefined") {
          throw new Error(`Unexpected Trial page offset: ${offset}`);
        }
        return await Promise.resolve(response);
      });

    renderActiveTrialHistory(queryClient);
    await waitForActiveTrialHistory(queryClient);
    await refreshLoadedTrialPages(queryClient, ID_OF_SIMULATION, { refreshAllPages: true });

    expect(listTrials.mock.calls.map(([, offset]) => offset)).toEqual([...OFFSETS_OF_LOADED_PAGES]);
  });

  it("marks the history stale when a targeted page refresh fails", async () => {
    const queryClient = new QueryClient();
    queryClients.push(queryClient);
    vi.spyOn(apiOfSimulation, "listTrials").mockRejectedValue(new Error("Temporary failure"));

    renderActiveTrialHistory(queryClient);
    await waitForActiveTrialHistory(queryClient);

    await expect(refreshLoadedTrialPages(queryClient, ID_OF_SIMULATION)).rejects.toThrow(
      "Temporary failure",
    );
    expect(
      queryClient.getQueryState(keysOfSimulation.trials(ID_OF_SIMULATION))?.isInvalidated,
    ).toBe(true);
  });

  it("does not fetch history pages when no active observer is using the query", async () => {
    const queryClient = new QueryClient();
    queryClients.push(queryClient);
    const listTrials = vi.spyOn(apiOfSimulation, "listTrials");
    queryClient.setQueryData(keysOfSimulation.trials(ID_OF_SIMULATION), DATA_OF_TRIAL_HISTORY);

    await refreshLoadedTrialPages(queryClient, ID_OF_SIMULATION);

    expect(listTrials).not.toHaveBeenCalled();
    expect(
      queryClient.getQueryState(keysOfSimulation.trials(ID_OF_SIMULATION))?.isInvalidated,
    ).toBe(true);
  });
});
