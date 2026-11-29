import type { ReactNode } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

interface OptionOfSelectWithLabel {
  label: ReactNode;
  value: string;
}

interface PropsOfSelectWithLabel {
  ariaLabel: string;
  className?: string;
  onValueChange: (value: string | null) => void;
  options: readonly OptionOfSelectWithLabel[];
  size?: "default" | "sm";
  value: string;
}

const SelectWithLabel = ({
  ariaLabel,
  className,
  onValueChange,
  options,
  size = "default",
  value,
}: PropsOfSelectWithLabel) => {
  const selectedLabel = options.find((option) => option.value === value)?.label ?? "";

  return (
    <Select onValueChange={onValueChange} value={value}>
      <SelectTrigger aria-label={ariaLabel} className={className} size={size}>
        <SelectValue>{selectedLabel}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export { SelectWithLabel };
export type { OptionOfSelectWithLabel, PropsOfSelectWithLabel };
