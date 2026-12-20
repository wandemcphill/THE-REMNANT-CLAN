import React from 'react';

interface TrcBrandLockupProps {
  compact?: boolean;
}

/**
 * Original bespoke inline SVG crest & broadcast title treatment for TRC Quiz Arena.
 */
export const TrcBrandLockup: React.FC<TrcBrandLockupProps> = ({
  compact = false,
}) => {
  if (compact) {
    return (
      <div className="flex items-center gap-2.5 select-none">
        <svg
          width="34"
          height="34"
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <polygon
            points="24,3 43,13.5 43,34.5 24,45 5,34.5 5,13.5"
            fill="#0F1736"
            stroke="#F5B731"
            strokeWidth="2.5"
          />
          <polygon
            points="24,9 37,16.5 37,31.5 24,39 11,31.5 11,16.5"
            fill="#1D4ED8"
            fillOpacity="0.32"
            stroke="#38BDF8"
            strokeWidth="1.4"
          />
          <path
            d="M16 19H32M24 19V33"
            stroke="#FDE68A"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="24" cy="13.5" r="2.2" fill="#F5B731" />
        </svg>
        <div className="leading-none">
          <span className="trc-display block text-base font-extrabold tracking-tight text-white whitespace-nowrap">
            TRC <span className="text-[#F5B731]">QUIZ ARENA</span>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3.5 sm:gap-4 select-none">
      <svg
        width="58"
        height="58"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0 drop-shadow-[0_6px_18px_rgba(245,183,49,0.28)]"
      >
        <polygon
          points="32,3 58,17.5 58,46.5 32,61 6,46.5 6,17.5"
          fill="#0B1330"
          stroke="#F5B731"
          strokeWidth="3"
        />
        <polygon
          points="32,10 51,20.5 51,43.5 32,54 13,43.5 13,20.5"
          fill="#1E3A8A"
          fillOpacity="0.45"
          stroke="#38BDF8"
          strokeWidth="1.5"
        />
        <path
          d="M20 25H44M32 25V44"
          stroke="#FDE68A"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M23 44L32 49L41 44"
          stroke="#38BDF8"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon points="32,14 35,19 29,19" fill="#F5B731" />
      </svg>
      <div>
        <div className="text-xs font-semibold tracking-[0.2em] uppercase text-[#38BDF8]">
          The Remnant Clan Studio
        </div>
        <h1 className="trc-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
          TRC <span className="text-[#F5B731]">Quiz Arena</span>
        </h1>
      </div>
    </div>
  );
};
