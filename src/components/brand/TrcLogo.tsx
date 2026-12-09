import Image from "next/image";

interface TrcLogoProps {
  size?: "sm" | "md" | "lg" | "xl";
  showWordmark?: boolean;
  subtitle?: string;
}

const SIZE_MAP = {
  sm: 34,
  md: 42,
  lg: 56,
  xl: 84,
};

export function TrcLogo({
  size = "md",
  showWordmark = true,
  subtitle = "THE REMNANT CLAN",
}: TrcLogoProps) {
  const px = SIZE_MAP[size];

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <div
        style={{ width: px, height: px }}
        className="relative shrink-0 rounded-xl overflow-hidden border border-amber-400/40 bg-[var(--trc-logo-plate)] shadow-[0_0_24px_rgba(230,185,83,0.22)]"
      >
        <Image
          src="/brand/trc-emblem.png"
          alt="TRC — The Remnant Clan Crest"
          fill
          sizes={`${px}px`}
          className="object-cover scale-110"
          priority
        />
      </div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1.5">
            <span className="font-black tracking-[0.2em] text-sm sm:text-base trc-gold-text">
              TRC
            </span>
            <span className="h-3 w-[1px] bg-amber-400/30" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-400">
              OFFICIAL HQ
            </span>
          </div>
          <span className="mt-1 text-[11px] sm:text-xs font-semibold tracking-[0.14em] text-zinc-200 uppercase">
            {subtitle}
          </span>
        </div>
      )}
    </div>
  );
}
