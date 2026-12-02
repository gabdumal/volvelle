import { EMPTY } from "@/shared/lib/utils";

const PERCENTAGE_SCALE = 100;

interface PropsOfProgressIndicator {
  label: string;
  percentage: number;
}

const ProgressIndicator = ({ label, percentage }: PropsOfProgressIndicator) => {
  const boundedPercentage = Math.min(PERCENTAGE_SCALE, Math.max(EMPTY, percentage));

  return (
    <div
      aria-label={label}
      aria-valuemax={PERCENTAGE_SCALE}
      aria-valuemin={EMPTY}
      aria-valuenow={boundedPercentage}
      className="h-2 overflow-hidden rounded-full bg-muted"
      role="progressbar"
    >
      <div
        className="h-full rounded-full bg-primary transition-[width]"
        style={{ width: `${boundedPercentage}%` }}
      />
    </div>
  );
};

export { ProgressIndicator };
