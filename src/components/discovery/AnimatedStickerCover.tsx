import type { ReactNode } from "react";

/**
 * A reusable sticker-style motion frame for game and quiz artwork.
 * The artwork itself remains semantic-free because the adjacent card title
 * carries the accessible name and description.
 */
export function AnimatedStickerCover({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`trc-animated-sticker-cover ${className}`}
      data-testid="animated-sticker-cover"
    >
      <div className="trc-animated-sticker-art">{children}</div>
      <span className="trc-animated-sticker-spark trc-animated-sticker-spark-one">✦</span>
      <span className="trc-animated-sticker-spark trc-animated-sticker-spark-two">✧</span>
    </div>
  );
}
