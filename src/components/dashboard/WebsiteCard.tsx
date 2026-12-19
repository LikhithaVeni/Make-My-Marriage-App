import { Badge } from "@/components/ui/Badge";
import { Card, CardLink } from "@/components/ui/Card";
import { CopyButton } from "@/components/ui/CopyButton";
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
        {/* One line, shortened with "…"; the full link opens or copies
            (decision 104). */}
        <div className="flex items-center gap-2 rounded-control border border-border bg-bg py-1 pr-1 pl-3">
          <a
            href={website.url}
            target="_blank"
            rel="noopener noreferrer"
            title={website.url}
            className="min-w-0 flex-1 truncate rounded-control text-small font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
          >
            {website.url.replace(/^https?:\/\//, "")}
          </a>
          <CopyButton text={website.url} />
        </div>
      </div>
    </Card>
  );
}
