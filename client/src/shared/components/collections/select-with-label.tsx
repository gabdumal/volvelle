import type { FocusEventHandler, ReactNode } from "react";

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
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  ariaLabel: string;
  className?: string;
  id?: string;
  onBlur?: FocusEventHandler<HTMLButtonElement>;
  onValueChange: (value: string | null) => void;
  options: readonly OptionOfSelectWithLabel[];
  placeholder?: string;
  size?: "default" | "sm";
  value: string;
}

const SelectWithLabel = ({
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ariaLabel,
  className,
  id,
  onBlur,
  onValueChange,
  options,
  placeholder,
  size = "default",
  value,
}: PropsOfSelectWithLabel) => {
  const selectedLabel = options.find((option) => option.value === value)?.label ?? "";

  return (
    <Select onValueChange={onValueChange} value={value}>
      <SelectTrigger
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-label={ariaLabel}
        className={className}
        id={id}
        onBlur={onBlur}
        size={size}
      >
        <SelectValue placeholder={placeholder}>{selectedLabel}</SelectValue>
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
