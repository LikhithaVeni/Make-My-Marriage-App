import { Card, CardLink } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Stat } from "@/components/ui/Stat";
import type { Dashboard } from "@/modules/dashboard";

interface InvitationsCardProps {
  invitations: Dashboard["invitations"];
  className?: string;
}

const inr = (n: number) => n.toLocaleString("en-IN");

/**
 * Stitch's Invitations card (decisions 79, 84): households not sent, sent
 * and opened, with the share that went out, and a link to send them.
 */
export function InvitationsCard({
  invitations,
  className,
}: InvitationsCardProps) {
  const total = invitations
    ? invitations.notSent + invitations.sent + invitations.opened
    : 0;
  return (
    <Card
      title="Invitations"
      className={className}
      aside={<Icon name="send" />}
      footer={
        <CardLink
          label="Send invitations"
          href="/invitations"
          available={invitations !== null}
        />
      }
    >
      {!invitations || total === 0 ? (
        <EmptyState
          title="No households yet"
          description="Add guests, then send each household its invitation by email or WhatsApp."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Not sent" value={inr(invitations.notSent)} />
            <Stat label="Sent" value={inr(invitations.sent)} />
            <Stat label="Opened" value={inr(invitations.opened)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="text-small text-text-muted">
              {inr(invitations.sent + invitations.opened)} of {inr(total)}{" "}
              {total === 1 ? "household" : "households"} invited
            </p>
            <ProgressBar
              value={invitations.sent + invitations.opened}
              max={total}
              label="Households invited"
            />
          </div>
          {invitations.noEmail > 0 && (
            <p className="text-small text-text-muted">
              {inr(invitations.noEmail)} without email: send theirs on WhatsApp.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
