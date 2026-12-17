import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import type { TrialSlotPreference } from "@/features/machine/data-access/schemas-of-machine-settings";
import type {
  SourceOfJvmHeapConfiguration,
  SourceOfJvmMemoryLimit,
} from "@/shared/api/types-of-machine-settings";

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

const NO_ACTIVE_TRIAL_SLOT_CAPACITY = 0;
const MINIMUM_COUNT_OF_TRIAL_SLOTS = 1;

const labelOfMemoryLimitSource = (source: SourceOfJvmMemoryLimit): string => {
  switch (source) {
    case "cgroup_v1":
      return "cgroup v1";
    case "cgroup_v2":
      return "cgroup v2";
    case "conservative_fallback":
      return "Conservative fallback";
    case "host_available_memory":
      return "Host available memory";
    default:
      throw new Error("Unsupported JVM memory limit source");
  }
};

const LABEL_OF_HEAP_CONFIGURATION_SOURCE: Record<SourceOfJvmHeapConfiguration, string> = {
  default: "Application default",
  environment: "Environment override",
};

const formatTrialSlotCount = (count: number): string =>
  `${count} ${count === MINIMUM_COUNT_OF_TRIAL_SLOTS ? "trial slot" : "trial slots"}`;

type ModeOfTrialSlots = TrialSlotPreference["mode"];

const isModeOfTrialSlots = (value: unknown): value is ModeOfTrialSlots =>
  value === "all_available" || value === "limited";

const SectionOfPerformance = () => {
  const queryClient = useQueryClient();
  const queryOfMachineSettings = useQuery(queriesOfMachine.settings());
  const mutationOfTrialSlotPreference = useMutation({
    mutationFn: mutationFunctionWithDevelopmentState(
      "machine:update-trial-slot-preference",
      apiOfMachine.updateTrialSlotPreference,
    ),
    onSuccess: (settings) => {
      queryClient.setQueryData(keysOfMachine.settings(), settings);
    },
  });

  const [modeOfTrialSlots, setModeOfTrialSlots] = useState<ModeOfTrialSlots>("all_available");
  const [limitOfTrialSlots, setLimitOfTrialSlots] = useState("1");
  const hasInitializedTrialSlotForm = useRef(false);

  useEffect(() => {
    const settings = queryOfMachineSettings.data;
    if (typeof settings === "undefined" || hasInitializedTrialSlotForm.current) {
      return;
    }

    hasInitializedTrialSlotForm.current = true;
    setModeOfTrialSlots(settings.preference.mode);
    setLimitOfTrialSlots(
      settings.preference.mode === "limited"
        ? String(settings.preference.limit)
        : String(settings.memoryAdmission.maximumTrialSlotCapacityByMemory),
    );
  }, [queryOfMachineSettings.data]);

  const retryMachineSettings = async (): Promise<void> => {
    await queryOfMachineSettings.refetch({ throwOnError: true });
  };

  if (typeof queryOfMachineSettings.data === "undefined") {
    if (queryOfMachineSettings.isLoading) {
      return (
        <Section title="Execution resources">
          <StateOfPendingContent label="Loading machine information…" />
        </Section>
      );
    }

    return (
      <Section title="Execution resources">
        <StateOfDataLoadingError
          description="Machine information and execution resource settings could not be loaded."
          error={queryOfMachineSettings.error ?? new Error("Machine settings are unavailable.")}
          onRetry={retryMachineSettings}
          title="Unable to load execution resources"
        />
      </Section>
    );
  }

  const settings = queryOfMachineSettings.data;
  const { capabilities } = settings;
  const maximumTrialSlotCapacity = settings.memoryAdmission.maximumTrialSlotCapacityByMemory;
  const numericLimitOfTrialSlots = Number(limitOfTrialSlots);
  const isValidLimitOfTrialSlots =
    Number.isInteger(numericLimitOfTrialSlots) &&
    numericLimitOfTrialSlots >= MINIMUM_COUNT_OF_TRIAL_SLOTS &&
    numericLimitOfTrialSlots <= maximumTrialSlotCapacity;

  let preferenceOfTrialSlotsToSave: TrialSlotPreference | null = null;
  if (modeOfTrialSlots === "all_available") {
    preferenceOfTrialSlotsToSave = { mode: "all_available" };
  } else if (isValidLimitOfTrialSlots) {
    preferenceOfTrialSlotsToSave = {
      limit: numericLimitOfTrialSlots,
      mode: "limited",
    };
  }

  const hasUnsavedChanges =
    preferenceOfTrialSlotsToSave !== null &&
    (preferenceOfTrialSlotsToSave.mode !== settings.preference.mode ||
      (preferenceOfTrialSlotsToSave.mode === "limited" &&
        settings.preference.mode === "limited" &&
        preferenceOfTrialSlotsToSave.limit !== settings.preference.limit));

  const saveTrialSlotPreference = (): void => {
    if (preferenceOfTrialSlotsToSave !== null) {
      mutationOfTrialSlotPreference.mutate(preferenceOfTrialSlotsToSave);
    }
  };

  const handleModeOfTrialSlotsChange = (value: unknown): void => {
    if (isModeOfTrialSlots(value)) {
      setModeOfTrialSlots(value);
      mutationOfTrialSlotPreference.reset();
    }
  };

  return (
    <Section title="Execution resources">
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
          Choose the maximum number of trials Volvelle may run at once. By default, it uses all
          memory-admitted slots. You may choose a lower limit. Changes apply after restart.
        </FieldDescription>

        <RadioGroup
          aria-label="Trial-slot allocation"
          className="flex flex-wrap gap-3"
          onValueChange={handleModeOfTrialSlotsChange}
          value={modeOfTrialSlots}
        >
          <FieldLabel className="min-w-0 flex-1 basis-92" htmlFor="trial-slots-all-available">
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>All memory-admitted slots</FieldTitle>
                <FieldDescription>
                  Allow up to {maximumTrialSlotCapacity} concurrent trials, subject to memory-safety
                  and runtime limits.
                </FieldDescription>
              </FieldContent>
              <RadioGroupItem id="trial-slots-all-available" value="all_available" />
            </Field>
          </FieldLabel>

          <FieldLabel className="min-w-0 flex-1 basis-92" htmlFor="trial-slots-limited">
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>Custom limit</FieldTitle>
                <FieldDescription>
                  Choose a lower maximum concurrent amount of trials.
                </FieldDescription>
              </FieldContent>
              <RadioGroupItem id="trial-slots-limited" value="limited" />
            </Field>
          </FieldLabel>
        </RadioGroup>

        {modeOfTrialSlots === "limited" ? (
          <Field>
            <FieldContent>
              <FieldLabel htmlFor="trial-slot-limit">Maximum concurrent trial slots</FieldLabel>
              <FieldDescription>
                Choose between {MINIMUM_COUNT_OF_TRIAL_SLOTS} and {maximumTrialSlotCapacity}. This
                is your own concurrency ceiling, not a performance recommendation.
              </FieldDescription>
            </FieldContent>

            <Input
              id="trial-slot-limit"
              max={maximumTrialSlotCapacity}
              min={MINIMUM_COUNT_OF_TRIAL_SLOTS}
              onChange={(event) => {
                setLimitOfTrialSlots(event.currentTarget.value);
                mutationOfTrialSlotPreference.reset();
              }}
              type="number"
              value={limitOfTrialSlots}
            />

            {settings.preference.mode === "limited" &&
            settings.preference.limit > maximumTrialSlotCapacity ? (
              <FieldError>
                The saved limit exceeds the current hard memory/runtime capacity. Volvelle will
                safely clamp it for this launch; choose a lower limit or use all memory-admitted
                slots to update the saved preference.
              </FieldError>
            ) : null}
          </Field>
        ) : null}

        {mutationOfTrialSlotPreference.error === null ? null : (
          <FieldError>{mutationOfTrialSlotPreference.error.message}</FieldError>
        )}

        <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-2">
          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Current session concurrency ceiling
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatTrialSlotCount(settings.activeTrialSlotCapacity)}
          </EntryOfDescriptionList>
          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Saved maximum concurrent trials after restart
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatTrialSlotCount(settings.trialSlotCapacityAfterRestart)}
          </EntryOfDescriptionList>
        </ListOfDescriptionEntries>

        {settings.activeTrialSlotCapacity === NO_ACTIVE_TRIAL_SLOT_CAPACITY ? (
          <FieldError>
            The available memory budget cannot admit the estimated heap and native envelope for the
            unified Ludii runtime. Reduce the configured heap with VOLVELLE_JVM_MAX_HEAP_MIB or free
            system memory, then restart Volvelle. The backend log records the admission assumptions.
          </FieldError>
        ) : null}

        {mutationOfTrialSlotPreference.isSuccess ? (
          <p className="text-sm text-muted-foreground" role="status">
            Saved locally. Restart Volvelle for the selected concurrency ceiling to take effect.
          </p>
        ) : null}

        <ContainerOfPills>
          <Button
            disabled={!hasUnsavedChanges || mutationOfTrialSlotPreference.isPending}
            onClick={saveTrialSlotPreference}
          >
            {mutationOfTrialSlotPreference.isPending ? "Saving…" : "Save changes"}
          </Button>
        </ContainerOfPills>
      </FieldSet>

      <FieldSet>
        <FieldLegend>Machine information</FieldLegend>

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

      <FieldSet>
        <FieldLegend>Runtime memory admission</FieldLegend>

        <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-4">
          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">Memory limit source</span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {labelOfMemoryLimitSource(settings.memoryAdmission.sourceOfMemoryLimit)}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">Heap configuration</span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {LABEL_OF_HEAP_CONFIGURATION_SOURCE[settings.memoryAdmission.sourceOfHeapConfiguration]}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Configured maximum JVM heap
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatMemoryInGibibytes(settings.memoryAdmission.maximumHeapBytes)} GiB
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Estimated native overhead
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatMemoryInGibibytes(settings.memoryAdmission.nativeOverheadBytes)} GiB
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Runtime memory envelope
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatMemoryInGibibytes(settings.memoryAdmission.estimatedJvmMemoryBytes)} GiB
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Per additional Trial-slot budget
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatMemoryInGibibytes(settings.memoryAdmission.perTrialSlotMemoryBudgetBytes)} GiB
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Hard memory-admitted capacity
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatTrialSlotCount(settings.memoryAdmission.maximumTrialSlotCapacityByMemory)}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                System/application reserve
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {settings.memoryAdmission.systemApplicationReserveBytes === null
              ? "Unavailable"
              : `${formatMemoryInGibibytes(
                  settings.memoryAdmission.systemApplicationReserveBytes,
                )} GiB`}
          </EntryOfDescriptionList>

          <EntryOfDescriptionList
            className="min-w-0 flex-1 basis-92"
            orientation="vertical"
            term={
              <span className="text-sm font-normal text-muted-foreground">
                Usable memory budget
              </span>
            }
            valueClassName="font-medium wrap-anywhere"
          >
            {formatMemoryInGibibytes(settings.memoryAdmission.usableMemoryBudgetBytes)} GiB
          </EntryOfDescriptionList>
        </ListOfDescriptionEntries>
      </FieldSet>
    </Section>
  );
};

export { SectionOfPerformance };
