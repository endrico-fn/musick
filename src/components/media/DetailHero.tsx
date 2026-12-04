import type { ReactNode } from "react";

import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { ExpandableBio } from "@/components/media/ExpandableBio";

interface DetailHeroProps {
  mode: "banner" | "artwork";
  kicker: string;
  title: string;
  imageUrl: string | null;
  fallbackAvatarUrl?: string | null;
  meta?: ReactNode;
  description?: string | null;
  actions: ReactNode;
  bleedBottom?: boolean;
}

export function DetailHero({
  mode,
  kicker,
  title,
  imageUrl,
  fallbackAvatarUrl,
  meta,
  description,
  actions,
  bleedBottom = false,
}: DetailHeroProps) {
  if (mode === "banner") {
    const hasWideBanner = Boolean(imageUrl && imageUrl !== fallbackAvatarUrl);
    return (
      <section
        className={
          bleedBottom
            ? "relative overflow-hidden"
            : "relative overflow-hidden border-b border-border-subtle/50"
        }
      >
        {hasWideBanner && imageUrl ? (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={imageUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-[center_20%] opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-bg-void via-bg-void/55 to-bg-void/10" />
            <div className="absolute inset-0 bg-gradient-to-r from-bg-void/90 via-bg-void/38 to-transparent" />
            {bleedBottom ? (
              <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-bg-void to-transparent" />
            ) : null}
          </div>
        ) : (
          <div className="ambient-hero pointer-events-none absolute inset-0" />
        )}

        <div
          className={
            bleedBottom
              ? "relative flex min-h-[310px] flex-col justify-end gap-4 px-4 pt-16 pb-12 sm:px-6 @xl:min-h-[390px] @xl:pt-24 @xl:pb-14 @3xl:min-h-[440px] lg:px-8"
              : "relative flex min-h-72 flex-col justify-end gap-4 px-4 pt-20 pb-8 sm:px-6 lg:px-8"
          }
        >
          <div className="flex flex-wrap items-end gap-4 sm:gap-5">
            {!hasWideBanner && fallbackAvatarUrl ? (
              <ArtworkFrame
                src={fallbackAvatarUrl}
                alt={title}
                sizeHint="hero"
                objectPosition="top"
                rounded="full"
                className="h-28 w-28 border-border-strong/60 shadow-2xl sm:h-36 sm:w-36"
              />
            ) : null}

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="kicker-label text-text-secondary">{kicker}</p>
              <h1 className="max-w-3xl text-display font-bold text-text-primary">{title}</h1>
              {meta ? <div className="text-body text-text-secondary">{meta}</div> : null}
            </div>
          </div>

          <ExpandableBio text={description} className="max-w-2xl" />

          <div className="flex flex-wrap items-center gap-2 pt-1">{actions}</div>
        </div>
      </section>
    );
  }

  return (
    <section className="ambient-hero relative border-b border-border-subtle/50 px-4 pt-6 pb-6 sm:px-6 sm:pt-8 sm:pb-7 lg:px-8">
      <div className="flex flex-wrap items-end gap-4 sm:gap-6">
        <ArtworkFrame
          src={imageUrl}
          alt={title}
          sizeHint="hero"
          rounded="lg"
          className="h-32 w-32 border-border-strong/60 shadow-2xl sm:h-44 sm:w-44"
        />

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="space-y-1">
            <p className="kicker-label">{kicker}</p>
            <h1 className="line-clamp-2 text-display font-bold text-text-primary">{title}</h1>
            {meta ? <div className="text-body text-text-secondary">{meta}</div> : null}
          </div>

          <ExpandableBio text={description} className="max-w-2xl" />

          <div className="flex flex-wrap items-center gap-2 pt-1">{actions}</div>
        </div>
      </div>
    </section>
  );
}
