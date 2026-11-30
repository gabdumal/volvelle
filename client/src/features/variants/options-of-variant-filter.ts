import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

const OPTIONS_OF_ORIGIN_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All origins", value: "all" },
  { label: "Default game", value: "default" },
  { label: "Rulesets", value: "ruleset" },
  { label: "Option combinations", value: "cartesian" },
];

const OPTIONS_OF_STATUS_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All variants", value: "all" },
  { label: "Included", value: "included" },
  { label: "Hidden", value: "hidden" },
];

export { OPTIONS_OF_ORIGIN_FILTER, OPTIONS_OF_STATUS_FILTER };
