import { Badge, Icon } from '@merlin/ui';

/* One non-interactive product-state badge in the shell header. The wrench
   glyph and label stay visible at every width; the accessible name carries the
   full testing scope. */
export function DevelopmentBadge() {
  return (
    <Badge
      className="nav-status"
      variant="accent"
      icon={<Icon name="wrench" />}
      role="note"
      aria-label="Merlin is in development. Not open for testing."
      title="Not open for testing"
    >
      <span className="nav-status__label">In development</span>
    </Badge>
  );
}
