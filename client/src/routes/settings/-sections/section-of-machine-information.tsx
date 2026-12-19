import type { ResponseOfMachineSettings_Serialize as ResponseOfMachineSettings } from "@/shared/api/generated/machine/commands";

import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { FieldLegend, FieldSet } from "@/shared/components/ui/field";
import { formatMemoryInGibibytes } from "@/shared/lib/format-memory-in-gibibytes";

type Props = Pick<ResponseOfMachineSettings, "capabilities">;

const SectionOfMachineInformation = ({ capabilities }: Props) => (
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
        term={<span className="text-sm font-normal text-muted-foreground">Logical processors</span>}
        valueClassName="font-medium wrap-anywhere"
      >
        {capabilities.logicalProcessorCount?.toString() ?? "Unavailable"}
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
        {capabilities.totalMemoryBytes === null
          ? "Unavailable"
          : `${formatMemoryInGibibytes(capabilities.totalMemoryBytes)} GiB`}
      </EntryOfDescriptionList>

      <EntryOfDescriptionList
        className="min-w-0 flex-1 basis-92"
        orientation="vertical"
        term={<span className="text-sm font-normal text-muted-foreground">Available memory</span>}
        valueClassName="font-medium wrap-anywhere"
      >
        {capabilities.availableMemoryBytes === null
          ? "Unavailable"
          : `${formatMemoryInGibibytes(capabilities.availableMemoryBytes)} GiB`}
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
);

export { SectionOfMachineInformation };
