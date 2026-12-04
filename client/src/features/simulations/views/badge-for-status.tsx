import { Badge } from "@/shared/components/ui/badge";

type VariantOfStatusBadge = NonNullable<Parameters<typeof Badge>[0]["variant"]>;

const VARIANTS_OF_STATUS: Record<string, VariantOfStatusBadge> = {
  cancelled: "destructive",
  completed: "secondary",
  failed: "destructive",
  running: "default",
};

interface PropsOfBadgeForStatus {
  label: string;
  status: string;
}

const BadgeForStatus = ({ label, status }: PropsOfBadgeForStatus) => (
  <Badge variant={VARIANTS_OF_STATUS[status] ?? "outline"}>{label}</Badge>
);

export { BadgeForStatus };
