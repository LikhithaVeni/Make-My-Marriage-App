import { Card, CardLink } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon, type IconName } from "@/components/ui/Icon";

interface ComingSoonCardProps {
  title: string;
  icon: IconName;
  /** "Comes with the guest list in Phase 2". */
  comesWith: string;
  /** What the card will show once its feature exists. */
  description: string;
  /** `available`: the page exists though the card's figures don't yet. */
  link: { label: string; href: string; available?: boolean };
  className?: string;
}

/**
 * A Stitch dashboard card whose feature isn't built yet (RSVP summary,
 * Invitations, Gallery, Wedding website). It holds its place in the layout
 * and says what it comes with, never sample numbers (decisions 73 and 79).
 */
export function ComingSoonCard({
  title,
  icon,
  comesWith,
  description,
  link,
  className,
}: ComingSoonCardProps) {
  return (
    <Card
      title={title}
      className={className}
      aside={<Icon name={icon} />}
      footer={
        <CardLink
          label={link.label}
          href={link.href}
          available={link.available ?? false}
        />
      }
    >
      <EmptyState title={comesWith} description={description} />
    </Card>
  );
}
