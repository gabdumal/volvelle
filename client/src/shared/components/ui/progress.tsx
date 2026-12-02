import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import { cn } from "cn";

const ProgressTrack = ({ className, ...props }: ProgressPrimitive.Track.Props) => (
  <ProgressPrimitive.Track
    className={cn(
      "relative flex h-3 w-full items-center overflow-x-hidden rounded-full bg-muted",
      className,
    )}
    data-slot="progress-track"
    {...props}
  />
);

const ProgressIndicator = ({ className, ...props }: ProgressPrimitive.Indicator.Props) => (
  <ProgressPrimitive.Indicator
    className={cn("h-full bg-primary transition-all", className)}
    data-slot="progress-indicator"
    {...props}
  />
);

const ProgressLabel = ({ className, ...props }: ProgressPrimitive.Label.Props) => (
  <ProgressPrimitive.Label
    className={cn("text-sm font-medium", className)}
    data-slot="progress-label"
    {...props}
  />
);

const ProgressValue = ({ className, ...props }: ProgressPrimitive.Value.Props) => (
  <ProgressPrimitive.Value
    className={cn("ml-auto text-sm text-muted-foreground tabular-nums", className)}
    data-slot="progress-value"
    {...props}
  />
);

const Progress = ({ children, className, value, ...props }: ProgressPrimitive.Root.Props) => (
  <ProgressPrimitive.Root
    className={cn("flex flex-wrap gap-3", className)}
    data-slot="progress"
    value={value}
    {...props}
  >
    {children}
    <ProgressTrack>
      <ProgressIndicator />
    </ProgressTrack>
  </ProgressPrimitive.Root>
);

export { Progress, ProgressTrack, ProgressIndicator, ProgressLabel, ProgressValue };
