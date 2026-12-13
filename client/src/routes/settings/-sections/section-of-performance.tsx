import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import type { SimulationWorkerPreference } from "@/features/machine/data-access/schemas-of-machine-settings";

import { apiOfMachine } from "@/features/machine/data-access/api-of-machine";
import { keysOfMachine, queriesOfMachine } from "@/features/machine/data-access/queries-of-machine";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { Button } from "@/shared/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/shared/components/ui/radio-group";
import { formatMemoryInGibibytes } from "@/shared/lib/format-memory-in-gibibytes";
import { mutationFunctionWithDevelopmentState } from "@/shared/mutation/mutation-function-with-development-state";

const NO_ACTIVE_WORKER_CAPACITY = 0;
const MINIMUM_COUNT_OF_SIMULATION_WORKERS = 1;

type ModeOfSimulationWorkers = SimulationWorkerPreference["mode"];

const isModeOfSimulationWorkers = (value: unknown): value is ModeOfSimulationWorkers =>
  value === "all_available" || value === "limited";

const SectionOfPerformance = () => {
  const queryClient = useQueryClient();
  const queryOfMachineSettings = useQuery(queriesOfMachine.settings());
  const mutationOfWorkerPreference = useMutation({
    mutationFn: mutationFunctionWithDevelopmentState(
      "machine:update-worker-preference",
      apiOfMachine.updateSimulationWorkerPreference,
    ),
    onSuccess: (settings) => {
      queryClient.setQueryData(keysOfMachine.settings(), settings);
    },
  });

  const [modeOfWorkers, setModeOfWorkers] = useState<ModeOfSimulationWorkers>("all_available");
  const [limitOfWorkers, setLimitOfWorkers] = useState("1");
  const hasInitializedWorkerForm = useRef(false);

  useEffect(() => {
    const settings = queryOfMachineSettings.data;
    if (typeof settings === "undefined" || hasInitializedWorkerForm.current) {
      return;
    }

    hasInitializedWorkerForm.current = true;
    setModeOfWorkers(settings.preference.mode);
    setLimitOfWorkers(
      settings.preference.mode === "limited"
        ? String(settings.preference.limit)
        : String(settings.capabilities.availableParallelism),
    );
  }, [queryOfMachineSettings.data]);

  const retryMachineSettings = async (): Promise<void> => {
    await queryOfMachineSettings.refetch({ throwOnError: true });
  };

  if (typeof queryOfMachineSettings.data === "undefined") {
    if (queryOfMachineSettings.isLoading) {
      return (
        <Section title="Performance">
          <StateOfPendingContent label="Loading machine information…" />
        </Section>
      );
    }

    return (
      <Section title="Performance">
        <StateOfDataLoadingError
          description="Machine information and performance settings could not be loaded."
          error={queryOfMachineSettings.error ?? new Error("Machine settings are unavailable.")}
          onRetry={retryMachineSettings}
          title="Unable to load performance settings"
        />
      </Section>
    );
  }

  const settings = queryOfMachineSettings.data;
  const { capabilities } = settings;
  const numericLimitOfWorkers = Number(limitOfWorkers);
  const isValidLimitOfWorkers =
    Number.isInteger(numericLimitOfWorkers) &&
    numericLimitOfWorkers >= MINIMUM_COUNT_OF_SIMULATION_WORKERS &&
    numericLimitOfWorkers <= capabilities.availableParallelism;

  let preferenceToSave: SimulationWorkerPreference | null = null;
  if (modeOfWorkers === "all_available") {
    preferenceToSave = { mode: "all_available" };
  } else if (isValidLimitOfWorkers) {
    preferenceToSave = { limit: numericLimitOfWorkers, mode: "limited" };
  }

  const hasUnsavedChanges =
    preferenceToSave !== null &&
    (preferenceToSave.mode !== settings.preference.mode ||
      (preferenceToSave.mode === "limited" &&
        settings.preference.mode === "limited" &&
        preferenceToSave.limit !== settings.preference.limit));

  const saveWorkerPreference = (): void => {
    if (preferenceToSave !== null) {
      mutationOfWorkerPreference.mutate(preferenceToSave);
    }
  };

  const handleModeOfWorkersChange = (value: unknown): void => {
    if (isModeOfSimulationWorkers(value)) {
      setModeOfWorkers(value);
      mutationOfWorkerPreference.reset();
    }
  };

  return (
    <Section title="Performance">
      {queryOfMachineSettings.error === null ? null : (
        <DataRefreshWarning
          description="The latest machine information could not be loaded. Previously loaded settings remain available and may be out of date."
          error={queryOfMachineSettings.error}
          headingLevel="h3"
          onRetry={retryMachineSettings}
        />
      )}

      <FieldSet>
        <FieldLegend>Simulation execution</FieldLegend>
        <FieldDescription>
          Choose the maximum number of Trials Volvelle may execute at the same time. A Trial slot
          is scheduled onto a supervised JVM shard; eligible workloads may share a shard, while
          uncertified workloads occupy a shard exclusively. JVM memory admission can reduce the
          effective slot capacity below this preference.
        </FieldDescription>

        <RadioGroup
          aria-label="Trial-slot allocation"
          className="flex flex-wrap gap-3"
          onValueChange={handleModeOfWorkersChange}
          value={modeOfWorkers}
        >
          <FieldLabel
            className="min-w-0 flex-1 basis-92"
            htmlFor="simulation-workers-all-available"
          >
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>All available slots</FieldTitle>
                <FieldDescription>
                  Request up to {capabilities.availableParallelism} concurrent Trial slots, subject
                  to JVM process and memory admission.
                </FieldDescription>
              </FieldContent>
              <RadioGroupItem id="simulation-workers-all-available" value="all_available" />
            </Field>
          </FieldLabel>

          <FieldLabel className="min-w-0 flex-1 basis-92" htmlFor="simulation-workers-limited">
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>Custom limit</FieldTitle>
                <FieldDescription>Choose a lower maximum concurrent Trial count.</FieldDescription>
              </FieldContent>
              <RadioGroupItem id="simulation-workers-limited" value="limited" />
            </Field>
          </FieldLabel>
        </RadioGroup>

        {modeOfWorkers === "limited" ? (
          <Field>
            <FieldContent>
              <FieldLabel htmlFor="simulation-worker-limit">
                Maximum concurrent Trial slots
              </FieldLabel>
              <FieldDescription>
                Choose between {MINIMUM_COUNT_OF_SIMULATION_WORKERS} and{" "}
                {capabilities.availableParallelism}.
              </FieldDescription>
            </FieldContent>

            <Input
              id="simulation-worker-limit"
              max={capabilities.availableParallelism}
              min={MINIMUM_COUNT_OF_SIMULATION_WORKERS}
              onChange={(event) => {
                setLimitOfWorkers(event.currentTarget.value);
                mutationOfWorkerPreference.reset();
              }}
              type="number"
              value={limitOfWorkers}
            />

            {settings.preference.mode === "limited" &&
            settings.preference.limit > capabilities.availableParallelism ? (
              <FieldError>
                The saved limit exceeds the parallelism currently available. Choose a lower limit or
                switch to all available Trial slots.
              </FieldError>
            ) : null}
          </Field>
        ) : null}

        {mutationOfWorkerPreference.error === null ? null : (
          <FieldError>{mutationOfWorkerPreference.error.message}</FieldError>
        )}

        <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-2">
          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Current Trial-slot capacity
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {settings.activeWorkerCapacity} Trial slots
          </EntryOfDescriptionList>
          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Saved Trial-slot capacity after restart
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {settings.workerCapacityAfterRestart} Trial slots
          </EntryOfDescriptionList>
        </ListOfDescriptionEntries>

        {settings.activeWorkerCapacity === NO_ACTIVE_WORKER_CAPACITY ? (
          <FieldError>
            The current JVM memory budget leaves no Trial execution slots after reserving one JVM
            for game inspection and compilation. Reduce the configured heap with
            VOLVELLE_JVM_MAX_HEAP_MIB or free system memory, then restart Volvelle. The backend log
            records the effective memory assumptions.
          </FieldError>
        ) : null}

        {mutationOfWorkerPreference.isSuccess ? (
          <p className="text-sm text-muted-foreground" role="status">
            Saved locally. Restart Volvelle for the saved Trial-slot limit to take effect.
          </p>
        ) : null}

        <ContainerOfPills>
          <Button
            disabled={!hasUnsavedChanges || mutationOfWorkerPreference.isPending}
            onClick={saveWorkerPreference}
          >
            {mutationOfWorkerPreference.isPending ? "Saving…" : "Save changes"}
          </Button>
        </ContainerOfPills>
      </FieldSet>

      <FieldSet>
        <FieldLegend>Machine information</FieldLegend>
        <FieldDescription>
          Hardware and operating-system information captured when Volvelle starts. These values are
          informational, not application limits.
        </FieldDescription>

        <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-4">
          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={<span className="text-sm font-normal text-muted-foreground">Processor</span>}
            valueClassName="font-medium wrap-anywhere"
          >
            {capabilities.cpuModel}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={<span className="text-sm font-normal text-muted-foreground">Architecture</span>}
            valueClassName="font-medium wrap-anywhere"
          >
            {capabilities.architecture}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={<span className="text-sm font-normal text-muted-foreground">Physical cores</span>}
            valueClassName="font-medium wrap-anywhere"
          >
            {capabilities.physicalCoreCount?.toString() ?? "Unavailable"}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">Logical processors</span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {capabilities.logicalProcessorCount.toString()}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Available parallelism
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {capabilities.availableParallelism.toString()}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={<span className="text-sm font-normal text-muted-foreground">Total memory</span>}
            valueClassName="font-medium wrap-anywhere"
          >
            {formatMemoryInGibibytes(capabilities.totalMemoryBytes)} GiB
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Available memory at startup
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatMemoryInGibibytes(capabilities.availableMemoryBytes)} GiB
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">Operating system</span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {capabilities.operatingSystem}
          </EntryOfDescriptionList>
        </ListOfDescriptionEntries>
      </FieldSet>
    </Section>
  );
};

export { SectionOfPerformance };
