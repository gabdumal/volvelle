import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type {
  PreferenceOfTrialSlots,
  ResponseOfMachineSettings_Serialize as ResponseOfMachineSettings,
} from "@/shared/api/generated/machine/commands";

import { apiOfMachine } from "@/features/machine/data-access/api-of-machine";
import { keysOfMachine, queriesOfMachine } from "@/features/machine/data-access/queries-of-machine";
import { SectionOfMachineInformation } from "@/routes/settings/-sections/section-of-machine-information";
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

const MINIMUM_COUNT_OF_TRIAL_SLOTS = 1;
const MINIMUM_JVM_MAX_HEAP_MEBIBYTES = 512;

const formatTrialSlotCount = (count: number): string =>
  `${count} ${count === MINIMUM_COUNT_OF_TRIAL_SLOTS ? "trial slot" : "trial slots"}`;

const getDescriptionOfMaximumJvmHeapCapacity = (
  maximumCapacityMebibytes: number | null,
  totalMemoryBytes: string | null,
  heapMebibytesAfterRestart: number,
) => {
  if (maximumCapacityMebibytes !== null) {
    return (
      <>
        Choose between {MINIMUM_JVM_MAX_HEAP_MEBIBYTES.toLocaleString()} and{" "}
        {maximumCapacityMebibytes.toLocaleString()} MiB.
      </>
    );
  }

  if (totalMemoryBytes === null) {
    return (
      <>
        System memory could not be detected. The default heap of{" "}
        {heapMebibytesAfterRestart.toLocaleString()} MiB will be used.
      </>
    );
  }

  return (
    <>
      Detected system memory cannot support the minimum heap and required reserve. The minimum heap
      of {heapMebibytesAfterRestart.toLocaleString()} MiB will be used.
    </>
  );
};

const getWarningForClampedMaximumJvmHeapPreference = (
  maximumCapacityMebibytes: number | null,
  totalMemoryBytes: string | null,
  heapMebibytesAfterRestart: number,
) => {
  if (maximumCapacityMebibytes !== null) {
    return (
      <FieldError>
        The saved preference exceeds this machine&apos;s detected capacity. The next JVM launch will
        use {heapMebibytesAfterRestart.toLocaleString()} MiB. Choose a lower value to save a
        compatible preference.
      </FieldError>
    );
  }

  if (totalMemoryBytes === null) {
    return (
      <FieldError>
        System memory could not be detected. The next JVM launch will use the default heap of{" "}
        {heapMebibytesAfterRestart.toLocaleString()} MiB.
      </FieldError>
    );
  }

  return (
    <FieldError>
      Detected system memory cannot support the saved preference while retaining the required
      reserve. The next JVM launch will use the minimum heap of{" "}
      {heapMebibytesAfterRestart.toLocaleString()} MiB.
    </FieldError>
  );
};

type ModeOfTrialSlots = PreferenceOfTrialSlots["mode"];

const isModeOfTrialSlots = (value: unknown): value is ModeOfTrialSlots =>
  value === "all_available" || value === "limited";

interface PropsOfPerformanceSettings {
  onRetry: () => Promise<void>;
  refreshError: Error | null;
  settings: ResponseOfMachineSettings;
}

const ContentOfPerformance = ({ onRetry, refreshError, settings }: PropsOfPerformanceSettings) => {
  const queryClient = useQueryClient();
  const mutationOfTrialSlotPreference = useMutation({
    mutationFn: apiOfMachine.updateTrialSlotPreference,
    onSuccess: (updatedSettings) => {
      queryClient.setQueryData(keysOfMachine.settings(), updatedSettings);
    },
  });
  const [modeOfTrialSlots, setModeOfTrialSlots] = useState<ModeOfTrialSlots>(
    settings.preference.mode,
  );
  const [limitOfTrialSlots, setLimitOfTrialSlots] = useState(() =>
    settings.preference.mode === "limited"
      ? String(settings.preference.limit)
      : String(settings.capabilities.availableParallelism),
  );
  const mutationOfMaximumJvmHeap = useMutation({
    mutationFn: apiOfMachine.updateMaximumJvmHeap,
    onSuccess: (updatedSettings) => {
      queryClient.setQueryData(keysOfMachine.settings(), updatedSettings);
    },
  });
  const [maximumHeapMebibytes, setMaximumHeapMebibytes] = useState(
    String(settings.maximumHeapPreferenceMebibytes),
  );

  const { capabilities } = settings;
  const maximumTrialSlotCapacity = capabilities.availableParallelism;
  const numericLimitOfTrialSlots = Number(limitOfTrialSlots);
  const isValidLimitOfTrialSlots =
    Number.isInteger(numericLimitOfTrialSlots) &&
    numericLimitOfTrialSlots >= MINIMUM_COUNT_OF_TRIAL_SLOTS &&
    numericLimitOfTrialSlots <= maximumTrialSlotCapacity;

  let preferenceOfTrialSlotsToSave: PreferenceOfTrialSlots | null = null;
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

  const maximumHeapCapacityMebibytes = capabilities.maximumJvmHeapCapacityMebibytes;
  const numericMaximumHeapMebibytes = Number(maximumHeapMebibytes);
  const isValidMaximumHeapMebibytes =
    maximumHeapCapacityMebibytes !== null &&
    Number.isInteger(numericMaximumHeapMebibytes) &&
    numericMaximumHeapMebibytes >= MINIMUM_JVM_MAX_HEAP_MEBIBYTES &&
    numericMaximumHeapMebibytes <= maximumHeapCapacityMebibytes;
  const hasUnsavedMaximumHeapChanges =
    isValidMaximumHeapMebibytes &&
    numericMaximumHeapMebibytes !== settings.maximumHeapPreferenceMebibytes;
  const isSavedHeapPreferenceClamped =
    settings.maximumHeapPreferenceMebibytes !== settings.maximumHeapMebibytesAfterRestart;
  const isDisplayingSavedHeapPreference =
    numericMaximumHeapMebibytes === settings.maximumHeapPreferenceMebibytes;

  const saveTrialSlotPreference = (): void => {
    if (preferenceOfTrialSlotsToSave !== null) {
      mutationOfTrialSlotPreference.mutate(preferenceOfTrialSlotsToSave);
    }
  };

  const saveMaximumJvmHeap = (): void => {
    if (isValidMaximumHeapMebibytes) {
      mutationOfMaximumJvmHeap.mutate(numericMaximumHeapMebibytes);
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
      {refreshError === null ? null : (
        <DataRefreshWarning
          description="The latest machine information could not be loaded. Previously loaded settings remain available and may be out of date."
          error={refreshError}
          headingLevel="h3"
          onRetry={onRetry}
        />
      )}

      <FieldSet>
        <FieldLegend>Simulation execution</FieldLegend>
        <FieldDescription>
          Choose the maximum number of trials Volvelle may run at once. By default, it uses all
          CPU-available concurrency. You may choose a lower limit.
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
                <FieldTitle>All available CPU parallelism</FieldTitle>
                <FieldDescription>
                  Allow up to {maximumTrialSlotCapacity} concurrent trials.
                </FieldDescription>
              </FieldContent>
              <RadioGroupItem id="trial-slots-all-available" value="all_available" />
            </Field>
          </FieldLabel>

          <FieldLabel className="min-w-0 flex-1 basis-92" htmlFor="trial-slots-limited">
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>Custom limit</FieldTitle>
                <FieldDescription>Limit maximum concurrent amount of trials.</FieldDescription>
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
                is your own lower concurrency ceiling.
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
                The saved limit exceeds the current effective CPU parallelism. Volvelle will clamp
                it for this launch; choose a lower limit or use all available CPU parallelism.
              </FieldError>
            ) : null}
          </Field>
        ) : null}

        {mutationOfTrialSlotPreference.error === null ? null : (
          <FieldError>{mutationOfTrialSlotPreference.error.message}</FieldError>
        )}

        <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-2" emphasis="value">
          <EntryOfDescriptionList
            className="flex-1 basis-92"
            orientation="vertical"
            term="Current session concurrency ceiling"
          >
            {formatTrialSlotCount(settings.activeTrialSlotCapacity)}
          </EntryOfDescriptionList>
          <EntryOfDescriptionList
            className="flex-1 basis-92"
            orientation="vertical"
            term="Saved maximum concurrent trials after restart"
          >
            {formatTrialSlotCount(settings.trialSlotCapacityAfterRestart)}
          </EntryOfDescriptionList>
        </ListOfDescriptionEntries>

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
        <FieldLegend>Ludii JVM memory</FieldLegend>
        <FieldDescription>
          Set the maximum Java heap for the shared Ludii JVM. All concurrent trials and other Ludii
          operations share this heap. By default, it uses 1536 MiB.
        </FieldDescription>

        <Field>
          <FieldContent>
            <FieldLabel htmlFor="maximum-jvm-heap">Maximum JVM heap (MiB)</FieldLabel>
            <FieldDescription>
              {getDescriptionOfMaximumJvmHeapCapacity(
                maximumHeapCapacityMebibytes,
                capabilities.totalMemoryBytes,
                settings.maximumHeapMebibytesAfterRestart,
              )}
            </FieldDescription>
          </FieldContent>
          <Input
            disabled={maximumHeapCapacityMebibytes === null}
            id="maximum-jvm-heap"
            min={MINIMUM_JVM_MAX_HEAP_MEBIBYTES}
            {...(maximumHeapCapacityMebibytes === null
              ? {}
              : { max: maximumHeapCapacityMebibytes })}
            onChange={(event) => {
              setMaximumHeapMebibytes(event.currentTarget.value);
              mutationOfMaximumJvmHeap.reset();
            }}
            type="number"
            value={maximumHeapMebibytes}
          />
          {maximumHeapCapacityMebibytes !== null &&
          !isValidMaximumHeapMebibytes &&
          !(isSavedHeapPreferenceClamped && isDisplayingSavedHeapPreference) ? (
            <FieldError>
              Enter a whole number between {MINIMUM_JVM_MAX_HEAP_MEBIBYTES.toLocaleString()} and{" "}
              {maximumHeapCapacityMebibytes.toLocaleString()} MiB.
            </FieldError>
          ) : null}
          {isSavedHeapPreferenceClamped && isDisplayingSavedHeapPreference
            ? getWarningForClampedMaximumJvmHeapPreference(
                maximumHeapCapacityMebibytes,
                capabilities.totalMemoryBytes,
                settings.maximumHeapMebibytesAfterRestart,
              )
            : null}
        </Field>

        {mutationOfMaximumJvmHeap.error === null ? null : (
          <FieldError>{mutationOfMaximumJvmHeap.error.message}</FieldError>
        )}

        <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-2" emphasis="value">
          <EntryOfDescriptionList
            className="flex-1 basis-92"
            orientation="vertical"
            term="Current session JVM heap ceiling"
          >
            {settings.activeMaximumHeapMebibytes.toLocaleString()} MiB
          </EntryOfDescriptionList>
          <EntryOfDescriptionList
            className="flex-1 basis-92"
            orientation="vertical"
            term="Saved maximum heap after restart"
          >
            {settings.maximumHeapMebibytesAfterRestart.toLocaleString()} MiB
          </EntryOfDescriptionList>
        </ListOfDescriptionEntries>

        {mutationOfMaximumJvmHeap.isSuccess ? (
          <p className="text-sm text-muted-foreground" role="status">
            Saved locally. Restart Volvelle for the selected JVM heap ceiling to take effect.
          </p>
        ) : null}

        <ContainerOfPills>
          <Button
            disabled={!hasUnsavedMaximumHeapChanges || mutationOfMaximumJvmHeap.isPending}
            onClick={saveMaximumJvmHeap}
          >
            {mutationOfMaximumJvmHeap.isPending ? "Saving…" : "Save heap limit"}
          </Button>
        </ContainerOfPills>
      </FieldSet>

      <SectionOfMachineInformation capabilities={capabilities} />
    </Section>
  );
};

const SectionOfPerformance = () => {
  const queryOfMachineSettings = useQuery(queriesOfMachine.settings());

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

  return (
    <ContentOfPerformance
      onRetry={retryMachineSettings}
      refreshError={queryOfMachineSettings.error}
      settings={queryOfMachineSettings.data}
    />
  );
};

export { SectionOfPerformance };
