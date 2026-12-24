import Image from "next/image";
import type { GameVisualKey } from "@/lib/products/catalog";

/**
 * Bespoke, authentic TRC visual artwork plates for all 9 operational non-quiz games.
 * Uses verified real public/ assets where appropriate (e.g., top-corner-football.webp)
 * and crisp domain-authentic vector compositions — never generic stock photos or
 * default engine placeholder icons.
 */
const FEATURED_GAME_POSTERS: Partial<Record<GameVisualKey, string>> = {
  boxing: "/images/featured-game-posters/boxing.webp",
  japa: "/images/featured-game-posters/japa.webp",
  danfo: "/images/featured-game-posters/danfo.webp",
  whot: "/images/featured-game-posters/whot.webp",
  "property-tycoon": "/images/featured-game-posters/property-tycoon.webp",
  checkers: "/images/featured-game-posters/checkers.webp",
};

export function GameArtworkPlate({
  gameId,
  compact = false,
  featuredPoster = false,
}: {
  gameId: GameVisualKey;
  compact?: boolean;
  featuredPoster?: boolean;
}) {
  const heightClass = compact ? "h-36 sm:h-40" : "h-44 sm:h-48";

  if (featuredPoster) {
    const posterSrc = FEATURED_GAME_POSTERS[gameId];
    if (posterSrc) {
      return (
        <div className="relative h-full w-full overflow-hidden bg-[#080F24]">
          <Image
            src={posterSrc}
            alt=""
            fill
            sizes="(max-width: 640px) 82vw, 22rem"
            className="object-cover"
          />
        </div>
      );
    }
  }

  switch (gameId) {
    case "ludo":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#0A183D] via-[#0F265C] to-[#08122B] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute -top-10 -left-10 h-36 w-36 rounded-full bg-[#2E6BFF]/30 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 -right-10 h-36 w-36 rounded-full bg-[#F5C542]/22 blur-2xl" />
          <svg
            viewBox="0 0 280 170"
            className="h-full w-full max-w-[260px] drop-shadow-[0_12px_24px_rgba(0,0,0,0.45)]"
            aria-hidden="true"
          >
            {/* Isometric-inspired Ludo board */}
            <rect x="65" y="15" width="150" height="140" rx="16" fill="#0B142C" stroke="#5C8EFF" strokeOpacity="0.45" strokeWidth="2" />
            {/* 4 Colored Yards */}
            <rect x="75" y="25" width="48" height="46" rx="9" fill="#FF5A36" fillOpacity="0.88" />
            <rect x="157" y="25" width="48" height="46" rx="9" fill="#10B981" fillOpacity="0.88" />
            <rect x="75" y="99" width="48" height="46" rx="9" fill="#2E6BFF" fillOpacity="0.9" />
            <rect x="157" y="99" width="48" height="46" rx="9" fill="#F5C542" fillOpacity="0.9" />
            {/* Yard Tokens */}
            <circle cx="90" cy="40" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="108" cy="40" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="90" cy="56" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="108" cy="56" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="172" cy="40" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="190" cy="40" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="172" cy="56" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="190" cy="56" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="90" cy="114" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="108" cy="114" r="6" fill="#FFF" fillOpacity="0.9" />
            <circle cx="172" cy="114" r="6" fill="#0B142C" fillOpacity="0.85" />
            <circle cx="190" cy="130" r="6" fill="#0B142C" fillOpacity="0.85" />
            {/* Center Home Cross */}
            <polygon points="140,85 123,71 157,71" fill="#10B981" />
            <polygon points="140,85 157,71 157,99" fill="#F5C542" />
            <polygon points="140,85 157,99 123,99" fill="#2E6BFF" />
            <polygon points="140,85 123,99 123,71" fill="#FF5A36" />
            <circle cx="140" cy="85" r="7" fill="#FFFFFF" />
            {/* Floating Die */}
            <g transform="translate(206 108) rotate(-12)">
              <rect width="34" height="34" rx="8" fill="#F8FAFC" stroke="#2E6BFF" strokeWidth="2" />
              <circle cx="10" cy="10" r="3" fill="#0B142C" />
              <circle cx="24" cy="10" r="3" fill="#0B142C" />
              <circle cx="17" cy="17" r="3" fill="#FF5A36" />
              <circle cx="10" cy="24" r="3" fill="#0B142C" />
              <circle cx="24" cy="24" r="3" fill="#0B142C" />
            </g>
          </svg>
        </div>
      );

    case "property-tycoon":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#131C3A] via-[#1C2A4D] to-[#0A1024] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute -top-8 right-4 h-36 w-36 rounded-full bg-[#F5C542]/24 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 left-4 h-36 w-36 rounded-full bg-[#10B981]/20 blur-2xl" />
          <svg
            viewBox="0 0 280 170"
            className="h-full w-full max-w-[270px]"
            aria-hidden="true"
          >
            {/* Lagos Skyline Silhouette */}
            <rect x="26" y="88" width="22" height="58" rx="3" fill="#182952" stroke="#F5C542" strokeOpacity="0.35" />
            <rect x="54" y="64" width="28" height="82" rx="3" fill="#1D3366" stroke="#F5C542" strokeOpacity="0.4" />
            <rect x="88" y="42" width="34" height="104" rx="4" fill="#233E7A" stroke="#F5C542" strokeOpacity="0.55" />
            <rect x="206" y="70" width="26" height="76" rx="3" fill="#192B57" stroke="#2CEAA3" strokeOpacity="0.4" />
            <rect x="236" y="92" width="20" height="54" rx="3" fill="#142246" />
            {/* Glowing Windows */}
            <rect x="96" y="54" width="6" height="6" rx="1" fill="#F5C542" />
            <rect x="108" y="54" width="6" height="6" rx="1" fill="#F5C542" />
            <rect x="96" y="68" width="6" height="6" rx="1" fill="#2CEAA3" />
            <rect x="108" y="68" width="6" height="6" rx="1" fill="#F5C542" />
            {/* Property Title Deeds */}
            <g transform="translate(128 34) rotate(5)">
              <rect width="84" height="108" rx="10" fill="#0B142C" stroke="#F5C542" strokeWidth="2" />
              <rect x="6" y="6" width="72" height="22" rx="6" fill="#F5C542" />
              <text x="42" y="20" textAnchor="middle" fill="#070D1F" fontSize="6.8" fontWeight="900" letterSpacing="0.3" fontFamily="sans-serif">
                BANANA ISLAND
              </text>
              <line x1="14" y1="44" x2="70" y2="44" stroke="#94A3B8" strokeOpacity="0.4" strokeWidth="3" strokeLinecap="round" />
              <line x1="14" y1="58" x2="58" y2="58" stroke="#94A3B8" strokeOpacity="0.3" strokeWidth="3" strokeLinecap="round" />
              <rect x="14" y="74" width="56" height="22" rx="6" fill="#10B981" fillOpacity="0.2" stroke="#2CEAA3" strokeOpacity="0.6" />
              <text x="42" y="89" textAnchor="middle" fill="#2CEAA3" fontSize="10" fontWeight="800" fontFamily="monospace">
                LAGOS 3D
              </text>
            </g>
          </svg>
        </div>
      );

    case "whot":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#230E1F] via-[#1B1638] to-[#090F24] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute -top-8 left-1/3 h-36 w-36 rounded-full bg-[#FF5A36]/25 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 right-6 h-36 w-36 rounded-full bg-[#F5C542]/20 blur-2xl" />
          <svg viewBox="0 0 280 170" className="h-full w-full max-w-[260px]" aria-hidden="true">
            {/* Left Card (Circle 14) */}
            <g transform="translate(56 36) rotate(-14)">
              <rect width="66" height="96" rx="10" fill="#FFF8EE" stroke="#FF5A36" strokeWidth="2.5" />
              <text x="10" y="20" fill="#B81D3A" fontSize="12" fontWeight="900" fontFamily="sans-serif">14</text>
              <circle cx="33" cy="50" r="16" fill="#B81D3A" />
            </g>
            {/* Right Card (Star 5) */}
            <g transform="translate(158 28) rotate(14)">
              <rect width="66" height="96" rx="10" fill="#FFF8EE" stroke="#F5C542" strokeWidth="2.5" />
              <text x="10" y="20" fill="#1B2A6B" fontSize="12" fontWeight="900" fontFamily="sans-serif">5</text>
              <polygon points="33,34 38,46 51,46 40,54 44,66 33,59 22,66 26,54 15,46 28,46" fill="#1B2A6B" />
            </g>
            {/* Center Hero Card (20 WHOT) */}
            <g transform="translate(105 22)">
              <rect width="72" height="106" rx="12" fill="#120B18" stroke="#F5C542" strokeWidth="2.5" />
              <text x="10" y="22" fill="#F5C542" fontSize="13" fontWeight="900" fontFamily="sans-serif">20</text>
              <text x="36" y="60" textAnchor="middle" fill="#FFFFFF" fontSize="15" fontWeight="900" letterSpacing="1.5" fontFamily="sans-serif">
                WHOT
              </text>
              <text x="36" y="76" textAnchor="middle" fill="#FF8568" fontSize="9" fontWeight="800" letterSpacing="1.2" fontFamily="sans-serif">
                ARENA
              </text>
              <text x="62" y="96" textAnchor="end" fill="#F5C542" fontSize="13" fontWeight="900" fontFamily="sans-serif">20</text>
            </g>
          </svg>
        </div>
      );

    case "scrabble":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#082221] via-[#0B2C32] to-[#071122] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute -top-8 left-8 h-36 w-36 rounded-full bg-[#10B981]/25 blur-2xl" />
          <svg viewBox="0 0 280 170" className="h-full w-full max-w-[270px]" aria-hidden="true">
            {/* Subtle 15x15 Grid Pattern */}
            <g stroke="#2CEAA3" strokeOpacity="0.18" strokeWidth="1">
              {[24, 52, 80, 108, 136, 164, 192, 220, 248].map((x) => (
                <line key={x} x1={x} y1="16" x2={x} y2="154" />
              ))}
              {[24, 50, 76, 102, 128, 154].map((y) => (
                <line key={y} x1="24" y1={y} x2="256" y2={y} />
              ))}
            </g>
            {/* Multiplier Square */}
            <rect x="28" y="28" width="24" height="22" rx="4" fill="#FF5A36" fillOpacity="0.85" />
            <text x="40" y="43" textAnchor="middle" fill="#FFF" fontSize="8" fontWeight="900" fontFamily="sans-serif">TW</text>
            <rect x="224" y="106" width="24" height="22" rx="4" fill="#2E6BFF" fillOpacity="0.85" />
            <text x="236" y="121" textAnchor="middle" fill="#FFF" fontSize="8" fontWeight="900" fontFamily="sans-serif">DL</text>
            {/* Wooden Tiles: L A G O S */}
            {[
              { l: "L", p: "1", x: 46 },
              { l: "A", p: "1", x: 84 },
              { l: "G", p: "2", x: 122 },
              { l: "O", p: "1", x: 160 },
              { l: "S", p: "1", x: 198 },
            ].map((tile) => (
              <g key={tile.x} transform={`translate(${tile.x} 66)`}>
                <rect width="34" height="38" rx="7" fill="#F8E7C1" stroke="#C99A49" strokeWidth="2" />
                <text x="16" y="25" textAnchor="middle" fill="#141824" fontSize="18" fontWeight="900" fontFamily="sans-serif">
                  {tile.l}
                </text>
                <text x="28" y="33" textAnchor="end" fill="#6B4F1D" fontSize="8" fontWeight="800" fontFamily="monospace">
                  {tile.p}
                </text>
              </g>
            ))}
          </svg>
        </div>
      );

    case "checkers":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#19123B] via-[#13183C] to-[#080E23] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute -top-10 right-8 h-36 w-36 rounded-full bg-[#8B5CF6]/28 blur-2xl" />
          <svg viewBox="0 0 280 170" className="h-full w-full max-w-[260px]" aria-hidden="true">
            <g transform="translate(65 18)">
              <rect width="150" height="134" rx="14" fill="#0B1228" stroke="#A78BFA" strokeOpacity="0.45" strokeWidth="2" />
              {[0, 1, 2, 3, 4].map((r) =>
                [0, 1, 2, 3, 4].map((c) => {
                  const dark = (r + c) % 2 === 1;
                  return (
                    <rect
                      key={`${r}-${c}`}
                      x={10 + c * 26}
                      y={10 + r * 22.8}
                      width="26"
                      height="22.8"
                      fill={dark ? "#1E2B57" : "#0F1836"}
                    />
                  );
                })
              )}
              {/* Red/Coral & Gold Crowned Pieces */}
              <circle cx="49" cy="21" r="8.5" fill="#FF5A36" stroke="#FFD6CC" strokeWidth="1.5" />
              <circle cx="101" cy="21" r="8.5" fill="#FF5A36" stroke="#FFD6CC" strokeWidth="1.5" />
              <circle cx="75" cy="67" r="9.5" fill="#F5C542" stroke="#FFF" strokeWidth="2" />
              <text x="75" y="70.5" textAnchor="middle" fill="#070D1F" fontSize="10" fontWeight="900">★</text>
              <circle cx="49" cy="112" r="8.5" fill="#A78BFA" stroke="#FFF" strokeWidth="1.5" />
              <circle cx="101" cy="112" r="8.5" fill="#A78BFA" stroke="#FFF" strokeWidth="1.5" />
            </g>
          </svg>
        </div>
      );

    case "drop-zone":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#231907] via-[#1B1733] to-[#080E24] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-36 w-44 rounded-full bg-[#F5C542]/28 blur-2xl" />
          <svg viewBox="0 0 280 170" className="h-full w-full max-w-[270px]" aria-hidden="true">
            {/* Arcade Cabinet Deck */}
            <polygon points="56,34 224,34 246,138 34,138" fill="#101A3B" stroke="#F5C542" strokeOpacity="0.5" strokeWidth="2" />
            {/* Moving Pusher Shelf */}
            <rect x="64" y="48" width="152" height="22" rx="6" fill="#2E6BFF" fillOpacity="0.85" stroke="#93C5FD" strokeWidth="1.5" />
            {/* Cascading Gold Coins */}
            {[
              { cx: 88, cy: 86, r: 12 },
              { cx: 118, cy: 90, r: 13 },
              { cx: 152, cy: 86, r: 12 },
              { cx: 184, cy: 92, r: 13 },
              { cx: 102, cy: 112, r: 14 },
              { cx: 138, cy: 116, r: 14 },
              { cx: 174, cy: 114, r: 13 },
              { cx: 140, cy: 144, r: 11 },
            ].map((coin, idx) => (
              <g key={idx}>
                <ellipse cx={coin.cx} cy={coin.cy + 3} rx={coin.r} ry={coin.r * 0.56} fill="#9A6E14" />
                <ellipse cx={coin.cx} cy={coin.cy} rx={coin.r} ry={coin.r * 0.56} fill="#F5C542" stroke="#FEF08A" strokeWidth="1.5" />
              </g>
            ))}
          </svg>
        </div>
      );

    case "penalty-clash":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#07262B] via-[#0B1F4C] to-[#060D21] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 h-36 w-52 rounded-full bg-[#2E6BFF]/28 blur-2xl" />
          {/* Goalpost + Target Lock SVG */}
          <svg viewBox="0 0 280 170" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <rect x="40" y="28" width="200" height="100" rx="6" fill="none" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="3" />
            <line x1="106" y1="28" x2="106" y2="128" stroke="#FFFFFF" strokeOpacity="0.14" strokeDasharray="4 4" />
            <line x1="174" y1="28" x2="174" y2="128" stroke="#FFFFFF" strokeOpacity="0.14" strokeDasharray="4 4" />
            <line x1="40" y1="78" x2="240" y2="78" stroke="#FFFFFF" strokeOpacity="0.14" strokeDasharray="4 4" />
            <circle cx="206" cy="54" r="14" fill="#FF5A36" fillOpacity="0.22" stroke="#FF5A36" strokeWidth="2" />
            <circle cx="206" cy="54" r="4" fill="#FF5A36" />
          </svg>
          {/* Verified real football art asset */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/gift-engine/gifts/top-corner-football.webp"
            alt="Penalty Clash 3D football"
            loading="lazy"
            className="relative z-10 h-28 w-28 object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.65)]"
          />
        </div>
      );

    case "danfo":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#291E05] via-[#171E3E] to-[#080E24] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute -top-8 left-12 h-36 w-44 rounded-full bg-[#F5C542]/28 blur-2xl" />
          <svg viewBox="0 0 280 170" className="h-full w-full max-w-[270px]" aria-hidden="true">
            {/* Road Perspective */}
            <polygon points="10,152 270,152 224,116 56,116" fill="#0B1328" />
            <line x1="80" y1="134" x2="124" y2="134" stroke="#F5C542" strokeWidth="3" strokeLinecap="round" />
            <line x1="154" y1="134" x2="200" y2="134" stroke="#F5C542" strokeWidth="3" strokeLinecap="round" />
            {/* Iconic Yellow Lagos Danfo Silhouette */}
            <g transform="translate(52 44)">
              <rect x="6" y="10" width="164" height="68" rx="14" fill="#F5C542" stroke="#FEF08A" strokeWidth="2" />
              {/* Black Commercial Stripes */}
              <rect x="6" y="46" width="164" height="7" fill="#0B1224" />
              <rect x="6" y="57" width="164" height="5" fill="#0B1224" />
              {/* Windows */}
              <rect x="18" y="20" width="32" height="20" rx="4" fill="#0D1938" />
              <rect x="56" y="20" width="32" height="20" rx="4" fill="#0D1938" />
              <rect x="94" y="20" width="32" height="20" rx="4" fill="#0D1938" />
              <path d="M132 20 h22 a8 8 0 0 1 8 8 v12 h-30 z" fill="#2E6BFF" fillOpacity="0.65" />
              {/* Headlight */}
              <rect x="162" y="56" width="9" height="10" rx="3" fill="#FFF" />
              {/* Wheels */}
              <circle cx="42" cy="78" r="14" fill="#090D1A" stroke="#94A3B8" strokeWidth="3" />
              <circle cx="42" cy="78" r="5" fill="#F5C542" />
              <circle cx="136" cy="78" r="14" fill="#090D1A" stroke="#94A3B8" strokeWidth="3" />
              <circle cx="136" cy="78" r="5" fill="#F5C542" />
            </g>
          </svg>
        </div>
      );

    case "boxing":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-[#080D1C]`}
          style={{
            background:
              "radial-gradient(circle at 18% 28%, rgba(239,68,68,0.36), transparent 34%), radial-gradient(circle at 84% 22%, rgba(59,130,246,0.34), transparent 35%), linear-gradient(135deg,#090D1B 5%,#17172B 52%,#080E1D 100%)",
          }}
        >
          <div className="pointer-events-none absolute -left-12 -top-8 h-44 w-44 rounded-full bg-[#EF4444]/20 blur-3xl" />
          <div className="pointer-events-none absolute -right-10 -top-8 h-44 w-44 rounded-full bg-[#2563EB]/25 blur-3xl" />
          <svg
            viewBox="0 0 480 270"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <path d="M0 34 82 0h74L0 102Z" fill="#FCA5A5" opacity=".08" />
            <path d="M480 30 392 0h-68l156 104Z" fill="#93C5FD" opacity=".1" />
            <circle cx="72" cy="48" r="34" fill="#EF4444" opacity=".12" />
            <circle cx="411" cy="38" r="42" fill="#3B82F6" opacity=".13" />
            <path d="M0 185H480M0 208H480M0 232H480" stroke="#F8FAFC" strokeWidth="3" opacity=".23" />
            <path d="M0 185H480" stroke="#EF4444" strokeWidth="4" opacity=".72" />
            <path d="M0 232H480" stroke="#F5C542" strokeWidth="4" opacity=".8" />

            <path d="M0 270 0 186Q30 148 93 147L173 170 195 270Z" fill="#781F2A" />
            <path d="M0 270 0 210Q52 170 113 178L161 270Z" fill="#991B1B" />
            <path d="M43 76Q44 23 100 14Q155 4 179 54L166 117Q150 155 108 154Q64 150 49 113Z" fill="#8E563D" />
            <path d="M42 77Q31 37 58 15Q92 -7 136 7Q173 16 184 53L170 74Q142 49 107 50Q75 51 52 88Z" fill="#15121B" />
            <path d="M56 76Q68 56 93 51Q121 42 151 57" fill="none" stroke="#0B0B12" strokeWidth="14" strokeLinecap="round" />
            <path d="M72 92 101 88M123 87 147 90" stroke="#20131A" strokeWidth="6" strokeLinecap="round" />
            <path d="M82 106Q96 112 108 106M128 104Q139 108 147 102" stroke="#120F14" strokeWidth="4" strokeLinecap="round" />
            <path d="M108 113Q116 127 127 115" fill="none" stroke="#603A31" strokeWidth="4" strokeLinecap="round" />
            <path d="M88 133Q118 151 148 130Q145 156 116 162Q95 158 88 133Z" fill="#20161A" />
            <path d="M36 166Q83 139 137 154L195 202 181 270H28Z" fill="#991B1B" />
            <path d="M52 174Q93 150 130 165L155 193 124 211 78 202Z" fill="#D6A64E" opacity=".9" />
            <path d="M155 173Q198 139 228 126L292 94 315 119 254 170 195 208Z" fill="#8E563D" />
            <path d="M182 155 210 140 235 165 211 184Z" fill="#F8FAFC" />
            <path d="M195 151 219 138 239 159 217 176Z" fill="#F5C542" />
            <path d="M281 74Q310 48 348 66Q383 82 373 119Q364 154 327 154Q291 148 279 117Z" fill="#8B503A" />
            <path d="M279 83Q280 42 321 24Q368 5 401 47L410 72 387 91Q367 65 333 73Q307 75 291 101Z" fill="#111018" />
            <path d="M298 46Q302 22 322 13M318 51Q326 22 345 11M340 57Q353 25 370 20M361 66Q377 39 393 37" fill="none" stroke="#0A0911" strokeWidth="8" strokeLinecap="round" />
            <path d="M300 108 321 104" stroke="#1A1115" strokeWidth="5" strokeLinecap="round" />
            <path d="M336 103Q349 108 361 101" fill="none" stroke="#1A1115" strokeWidth="4" strokeLinecap="round" />
            <path d="M340 119Q352 126 363 117" fill="none" stroke="#F4C5AE" strokeWidth="3" strokeLinecap="round" />
            <path d="M291 157Q343 138 390 153L480 203V270H291Z" fill="#153B75" />
            <path d="M313 163Q357 143 396 160L423 190 384 207 333 195Z" fill="#2563EB" />
            <path d="M285 181Q325 155 350 151L388 161 377 194 333 211 296 222Z" fill="#8B503A" opacity=".88" />

            <path d="M300 92 323 83 346 91 351 108 337 128 310 127 292 110Z" fill="#991B1B" stroke="#FCA5A5" strokeWidth="3" transform="rotate(-13 322 106)" />
            <path d="M289 105 312 92 328 100 320 130 299 137 284 122Z" fill="#E5E7EB" opacity=".98" />
            <path d="M278 91Q297 56 337 68Q370 76 375 107Q379 132 357 147Q324 162 294 139Q271 121 278 91Z" fill="#C51F2E" stroke="#FFB4A7" strokeWidth="4" transform="rotate(-13 324 108)" />
            <path d="M290 82Q320 61 346 78" fill="none" stroke="#FCA5A5" strokeWidth="7" strokeLinecap="round" transform="rotate(-13 324 108)" />
            <path d="M278 105Q246 83 224 73M273 123Q240 123 220 138M285 76Q270 56 253 48M363 77Q387 60 404 53M367 117Q395 130 417 139M347 145Q355 165 371 180" fill="none" stroke="#FDE68A" strokeWidth="4" strokeLinecap="round" opacity=".9" />
            <path d="M354 73 372 52 378 75 399 75 382 91 391 111 368 101 350 116 352 93 333 82Z" fill="#FFF7D6" opacity=".92" />
            <circle cx="376" cy="85" r="8" fill="#FFF7D6" />
            <circle cx="390" cy="118" r="4" fill="#FDE68A" />
            <circle cx="263" cy="69" r="4" fill="#FDE68A" />
            <circle cx="250" cy="143" r="3" fill="#FDE68A" />
            <path d="M28 51 77 33M19 67 61 55M442 157 473 171M430 176 470 195" stroke="#E2E8F0" strokeWidth="3" opacity=".42" strokeLinecap="round" />
          </svg>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050A18]/35 via-transparent to-[#050A18]/5" />
        </div>
      );
      
    case "japa":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#1B103B] via-[#131941] to-[#060B1A] flex items-center justify-center`}
        >
          <div className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 h-36 w-52 rounded-full bg-[#8B5CF6]/30 blur-2xl" />
          <svg viewBox="0 0 280 170" className="h-full w-full max-w-[270px]" aria-hidden="true">
            {/* Connected Global Arc (Lagos -> London -> Atlanta) */}
            <path d="M36 116 Q140 24 244 108" fill="none" stroke="#A78BFA" strokeWidth="2" strokeDasharray="5 5" />
            <circle cx="36" cy="116" r="6" fill="#2CEAA3" />
            <circle cx="140" cy="64" r="6" fill="#2E6BFF" />
            <circle cx="244" cy="108" r="6" fill="#FF5A36" />
            <text x="36" y="136" textAnchor="middle" fill="#A7F3D0" fontSize="9" fontWeight="800" fontFamily="monospace">LAGOS</text>
            <text x="140" y="50" textAnchor="middle" fill="#BFDBFE" fontSize="9" fontWeight="800" fontFamily="monospace">LONDON</text>
            <text x="244" y="128" textAnchor="middle" fill="#FECDD3" fontSize="9" fontWeight="800" fontFamily="monospace">ATLANTA</text>
            {/* JAPA Typographic Plate */}
            <text x="140" y="108" textAnchor="middle" fill="#FFFFFF" fontSize="30" fontWeight="900" letterSpacing="7" fontFamily="sans-serif">
              JAPA
            </text>
            <text x="140" y="126" textAnchor="middle" fill="#C4B5FD" fontSize="9" fontWeight="700" letterSpacing="2" fontFamily="monospace">
              18+ LIVING WORLD · WASD + E
            </text>
          </svg>
        </div>
      );

    case "trc-quiz-arena":
      return (
        <div
          className={`relative ${heightClass} w-full overflow-hidden bg-gradient-to-br from-[#0B1438] via-[#131F52] to-[#070B1E] flex items-center justify-between px-5`}
        >
          <div className="pointer-events-none absolute -top-10 -left-8 h-36 w-36 rounded-full bg-[#F5B731]/25 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 right-2 h-36 w-36 rounded-full bg-[#38BDF8]/25 blur-2xl" />
          <svg
            viewBox="0 0 180 140"
            className="relative z-10 h-32 w-44 shrink-0"
            aria-hidden="true"
          >
            {/* Three Competitive Studio Pillars */}
            <rect x="8" y="42" width="44" height="74" rx="8" fill="#16214D" stroke="#F5B731" strokeWidth="2" />
            <text x="30" y="64" textAnchor="middle" fill="#FDE68A" fontSize="9" fontWeight="900">+200</text>
            <text x="30" y="82" textAnchor="middle" fill="#CBD5E1" fontSize="6.5" fontWeight="700">SPEED</text>
            <rect x="64" y="26" width="52" height="90" rx="8" fill="#12275A" stroke="#38BDF8" strokeWidth="2" />
            <rect x="75" y="34" width="30" height="16" rx="3" fill="#F5B731" />
            <text x="90" y="45" textAnchor="middle" fill="#070B1E" fontSize="7.5" fontWeight="900">TRC</text>
            <text x="90" y="72" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="800">12-RUNG</text>
            <text x="90" y="88" textAnchor="middle" fill="#6EE7B7" fontSize="7" fontWeight="800">ELADA</text>
            <rect x="128" y="42" width="44" height="74" rx="8" fill="#0E2249" stroke="#10B981" strokeWidth="2" />
            <text x="150" y="64" textAnchor="middle" fill="#6EE7B7" fontSize="8" fontWeight="900">SKIP 0</text>
            <text x="150" y="82" textAnchor="middle" fill="#CBD5E1" fontSize="6.5" fontWeight="700">RISK</text>
          </svg>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/games/trc-quiz-arena/images/ara_host_chidi_1797640181089.jpg"
            alt="Host Chidi on the TRC Quiz Arena broadcast stage"
            loading="lazy"
            className="relative z-10 h-28 w-28 sm:h-32 sm:w-32 rounded-2xl object-cover border-2 border-[#F5B731]/75 shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
          />
        </div>
      );
  }
}
