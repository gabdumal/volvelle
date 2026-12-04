import { IconChevronDown } from "@tabler/icons-react";

import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";

import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import {
  MAXIMUM_VALUE_OF_U32,
  MINIMUM_POSITIVE_VALUE,
} from "@/features/simulations/model/constants-of-simulation";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldsOfSimulationAgentLimits {
  countOfCustomLimits: number;
  index: number;
  selectedAgent: DtoOfLudiiRegisteredAgent | null;
}

const DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_AGENT_LIMITS: PropsOfFieldsOfSimulationAgentLimits = {
  countOfCustomLimits: EMPTY,
  index: EMPTY,
  selectedAgent: null,
};

const FieldsOfSimulationAgentLimits = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_AGENT_LIMITS,
  render: function render({ countOfCustomLimits, form, index, selectedAgent }) {
    const nameOfLeniency = `assignments[${index}].leniency` as const;
    const nameOfMaxIterations = `assignments[${index}].maxIterationsPerMove` as const;
    const nameOfMaxSearchDepth = `assignments[${index}].maxSearchDepthPerMove` as const;
    const nameOfMaxSeconds = `assignments[${index}].maxSecondsPerMove` as const;
    const labelOfCustomLimits =
      countOfCustomLimits === EMPTY
        ? "Use defaults"
        : `${countOfCustomLimits} custom ${
            countOfCustomLimits === MINIMUM_POSITIVE_VALUE ? "limit" : "limits"
          }`;

    return (
      <Collapsible className="text-sm">
        <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 text-left font-medium">
          <span>Agent limits (optional)</span>
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            {labelOfCustomLimits}
          </span>
          <IconChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-data-[open]:rotate-180"
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-3 grid gap-3 sm:grid-cols-2">
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Leave a field empty to use the agent or Ludii default.
          </p>
          <form.AppField name={nameOfMaxSeconds}>
            {(field) => (
              <field.FieldForNumber
                label="Maximum seconds per move"
                placeholder={
                  selectedAgent?.defaultMaxSecondsPerMove?.toString() ?? "Use Ludii default"
                }
                step="any"
              />
            )}
          </form.AppField>
          <form.AppField name={nameOfMaxIterations}>
            {(field) => (
              <field.FieldForNumber
                label="Maximum iterations per move"
                max={MAXIMUM_VALUE_OF_U32}
                min={MINIMUM_POSITIVE_VALUE}
                placeholder={
                  selectedAgent?.defaultMaxIterationsPerMove?.toString() ?? "Use Ludii default"
                }
                step={MINIMUM_POSITIVE_VALUE}
              />
            )}
          </form.AppField>
          <form.AppField name={nameOfMaxSearchDepth}>
            {(field) => (
              <field.FieldForNumber
                label="Maximum search depth per move"
                max={MAXIMUM_VALUE_OF_U32}
                min={MINIMUM_POSITIVE_VALUE}
                placeholder={
                  selectedAgent?.defaultMaxSearchDepthPerMove?.toString() ?? "Use Ludii default"
                }
                step={MINIMUM_POSITIVE_VALUE}
              />
            )}
          </form.AppField>
          <form.AppField name={nameOfLeniency}>
            {(field) => (
              <field.FieldForNumber
                label="Leniency"
                placeholder={selectedAgent?.defaultLeniency?.toString() ?? "Use Ludii default"}
                step="any"
              />
            )}
          </form.AppField>
        </CollapsibleContent>
      </Collapsible>
    );
  },
});

export { FieldsOfSimulationAgentLimits };
