import type { MachineSettings } from "@/features/machine/data-access/schemas-of-machine-settings";
import type {
  SourceOfJvmHeapConfiguration,
  SourceOfJvmMemoryLimit,
} from "@/shared/api/types-of-machine-settings";

import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { FieldLegend, FieldSet } from "@/shared/components/ui/field";
import { formatMemoryInGibibytes } from "@/shared/lib/format-memory-in-gibibytes";

const MINIMUM_COUNT_OF_TRIAL_SLOTS = 1;

const labelOfMemoryLimitSource = (source: SourceOfJvmMemoryLimit): string => {
  switch (source) {
    case "cgroup":
      return "Process cgroup memory";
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

type Props = Pick<MachineSettings, "capabilities" | "memoryAdmission">;

const SectionOfMachineDiagnostics = ({ capabilities, memoryAdmission }: Props) => (
  <>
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
            <span className="text-sm font-normal text-muted-foreground">Available parallelism</span>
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
          term={<span className="text-sm font-normal text-muted-foreground">Operating system</span>}
          valueClassName="font-medium wrap-anywhere"
        >
          {capabilities.operatingSystem}
        </EntryOfDescriptionList>
      </ListOfDescriptionEntries>
    </FieldSet>

    <FieldSet>
      <FieldLegend>Runtime memory admission (advanced)</FieldLegend>

      <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-4">
        <EntryOfDescriptionList
          className="min-w-0 flex-1 basis-92"
          orientation="vertical"
          term={
            <span className="text-sm font-normal text-muted-foreground">Memory limit source</span>
          }
          valueClassName="font-medium wrap-anywhere"
        >
          {labelOfMemoryLimitSource(memoryAdmission.sourceOfMemoryLimit)}
        </EntryOfDescriptionList>

        <EntryOfDescriptionList
          className="min-w-0 flex-1 basis-92"
          orientation="vertical"
          term={
            <span className="text-sm font-normal text-muted-foreground">Heap configuration</span>
          }
          valueClassName="font-medium wrap-anywhere"
        >
          {LABEL_OF_HEAP_CONFIGURATION_SOURCE[memoryAdmission.sourceOfHeapConfiguration]}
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
          {formatMemoryInGibibytes(memoryAdmission.maximumHeapBytes)} GiB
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
          {formatMemoryInGibibytes(memoryAdmission.nativeOverheadBytes)} GiB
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
          {formatMemoryInGibibytes(memoryAdmission.estimatedJvmMemoryBytes)} GiB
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
          {formatMemoryInGibibytes(memoryAdmission.perTrialSlotMemoryBudgetBytes)} GiB
        </EntryOfDescriptionList>

        <EntryOfDescriptionList
          className="min-w-0 flex-1 basis-92"
          orientation="vertical"
          term={
            <span className="text-sm font-normal text-muted-foreground">
              Estimated memory-supported Trial slots
            </span>
          }
          valueClassName="font-medium wrap-anywhere"
        >
          {formatTrialSlotCount(memoryAdmission.maximumTrialSlotCapacityByMemory)}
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
          {memoryAdmission.systemApplicationReserveBytes === null
            ? "Unavailable"
            : `${formatMemoryInGibibytes(memoryAdmission.systemApplicationReserveBytes)} GiB`}
        </EntryOfDescriptionList>

        <EntryOfDescriptionList
          className="min-w-0 flex-1 basis-92"
          orientation="vertical"
          term={
            <span className="text-sm font-normal text-muted-foreground">Usable memory budget</span>
          }
          valueClassName="font-medium wrap-anywhere"
        >
          {formatMemoryInGibibytes(memoryAdmission.usableMemoryBudgetBytes)} GiB
        </EntryOfDescriptionList>
      </ListOfDescriptionEntries>
    </FieldSet>
  </>
);

export { SectionOfMachineDiagnostics };
