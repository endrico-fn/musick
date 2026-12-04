import { ExpandableBio } from "@/components/media/ExpandableBio";
import { SectionHeader } from "@/components/media/MediaSections";

interface ArtistAboutSectionProps {
  name: string;
  description: string | null;
  totalViews?: string | null;
  monthlyListeners: string | null;
  subscribers: string | null;
}

export function ArtistAboutSection({
  name,
  description,
  totalViews,
  monthlyListeners,
  subscribers,
}: ArtistAboutSectionProps) {
  const hasContent = Boolean(description?.trim() || totalViews || monthlyListeners || subscribers);
  if (!hasContent) return null;

  const stats = [
    monthlyListeners ? { label: "Monthly Audience", value: monthlyListeners } : null,
    subscribers ? { label: "Subscribers", value: subscribers } : null,
    totalViews ? { label: "Total Views", value: totalViews } : null,
  ].filter((item): item is { label: string; value: string } => item !== null);

  return (
    <section className="space-y-3 border-t border-border-subtle/50 pt-7">
      <SectionHeader title={`About ${name}`} />
      <div className="space-y-4 rounded-xl border border-border-subtle/70 bg-bg-surface/55 p-5">
        {stats.length > 0 ? (
          <div className="flex flex-wrap gap-6 border-b border-border-subtle/50 pb-4">
            {stats.map((stat) => (
              <div key={stat.label} className="space-y-0.5">
                <p className="kicker-label">{stat.label}</p>
                <p className="font-mono text-body font-medium tabular-nums text-text-primary">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        <ExpandableBio text={description} threshold={260} className="max-w-3xl" />
      </div>
    </section>
  );
}
