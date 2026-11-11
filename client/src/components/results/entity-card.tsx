import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const AMOUNT_OF_SKELETON_CARDS = 6;

const EntityCardSkeleton = () => (
  <Card size="sm">
    <CardHeader>
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </CardHeader>
  </Card>
);

interface PropsOfEntityCard {
  description: string;
  name: string;
}

const EntityCard = ({ description, name }: PropsOfEntityCard) => (
  <Card size="sm">
    <CardHeader>
      <CardTitle className="truncate">{name}</CardTitle>
      <CardDescription>
        {description || "No description provided."}
      </CardDescription>
    </CardHeader>
  </Card>
);

export type { PropsOfEntityCard };
export { AMOUNT_OF_SKELETON_CARDS, EntityCard, EntityCardSkeleton };
