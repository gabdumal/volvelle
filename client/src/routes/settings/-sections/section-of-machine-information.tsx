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

    <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-4" emphasis="value">
      <EntryOfDescriptionList className="flex-1 basis-92" orientation="vertical" term="Processor">
        {capabilities.cpuModel}
      </EntryOfDescriptionList>

      <EntryOfDescriptionList
        className="flex-1 basis-92"
        orientation="vertical"
        term="Architecture"
      >
        {capabilities.architecture}
      </EntryOfDescriptionList>

      <EntryOfDescriptionList
        className="flex-1 basis-92"
        orientation="vertical"
        term="Physical cores"
      >
        {capabilities.physicalCoreCount?.toString() ?? "Unavailable"}
      </EntryOfDescriptionList>

      <EntryOfDescriptionList
        className="flex-1 basis-92"
        orientation="vertical"
        term="Logical processors"
      >
        {capabilities.logicalProcessorCount?.toString() ?? "Unavailable"}
      </EntryOfDescriptionList>

      <EntryOfDescriptionList
        className="flex-1 basis-92"
        orientation="vertical"
        term="Available parallelism"
      >
        {capabilities.availableParallelism.toString()}
      </EntryOfDescriptionList>

      <EntryOfDescriptionList
        className="flex-1 basis-92"
        orientation="vertical"
        term="Total memory"
      >
        {capabilities.totalMemoryBytes === null
          ? "Unavailable"
          : `${formatMemoryInGibibytes(capabilities.totalMemoryBytes)} GiB`}
      </EntryOfDescriptionList>

      <EntryOfDescriptionList
        className="flex-1 basis-92"
        orientation="vertical"
        term="Available memory"
      >
        {capabilities.availableMemoryBytes === null
          ? "Unavailable"
          : `${formatMemoryInGibibytes(capabilities.availableMemoryBytes)} GiB`}
      </EntryOfDescriptionList>

      <EntryOfDescriptionList
        className="flex-1 basis-92"
        orientation="vertical"
        term="Operating system"
      >
        {capabilities.operatingSystem}
      </EntryOfDescriptionList>
    </ListOfDescriptionEntries>
  </FieldSet>
);

export { SectionOfMachineInformation };
