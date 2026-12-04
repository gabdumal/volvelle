import type { ReactNode } from "react";

import { Badge } from "@/shared/components/ui/badge";

type VariantOfStatusBadge = NonNullable<Parameters<typeof Badge>[0]["variant"]>;

const VARIANTS_OF_STATUS: Partial<Record<string, VariantOfStatusBadge>> = {
  cancelled: "destructive",
  cancelling: "destructive",
  completed: "secondary",
  failed: "destructive",
  paused: "secondary",
  pausing: "secondary",
  queued: "outline",
  running: "default",
  stopped: "outline",
  stopping: "secondary",
};

interface PropsOfBadgeForStatus {
  className?: string;
  icon?: ReactNode;
  label: string;
  status: string;
}

const BadgeForStatus = ({ className, icon, label, status }: PropsOfBadgeForStatus) => (
  <Badge className={className} variant={VARIANTS_OF_STATUS[status] ?? "outline"}>
    {icon}
    {label}
  </Badge>
);

export { BadgeForStatus };
