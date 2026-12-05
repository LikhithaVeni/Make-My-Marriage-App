import { Badge } from "@/components/ui/Badge";
import { Card, CardLink } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import type { Dashboard } from "@/modules/dashboard";

interface WebsiteCardProps {
  website: Dashboard["website"];
  className?: string;
}

/**
 * Stitch's Wedding website card (decisions 79, 86): published or not, and
 * the public link to share.
 */
export function WebsiteCard({ website, className }: WebsiteCardProps) {
  return (
    <Card
      title="Wedding website"
      className={className}
      aside={<Icon name="globe" />}
      footer={<CardLink label="Website settings" href="/website" available />}
    >
      <div className="flex flex-col gap-3">
        <div>
          <Badge tone={website.published ? "success" : "neutral"}>
            {website.published ? "Published" : "Not published"}
          </Badge>
        </div>
        <p className="text-small text-text-muted">
          {website.published
            ? "Share this link, for example on your WhatsApp status:"
            : "Visitors see “coming soon” until it's published. The link will be:"}
        </p>
        <a
          href={website.url}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-control text-small font-medium break-all text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          {website.url.replace(/^https?:\/\//, "")}
        </a>
      </div>
    </Card>
  );
}
