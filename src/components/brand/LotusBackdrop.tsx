import Image from "next/image";

import bottomLeft from "../../../public/brand/lotus-corner-bottom-left.webp";
import topRight from "../../../public/brand/lotus-corner-top-right.webp";
import texture from "../../../public/brand/lotus-texture.jpg";

/** Each lotus cluster's width: up to 40% of the screen, at most 360 px. */
const cornerClass = "absolute h-auto w-[min(40vw,360px)]";

/**
 * The traditional lotus backdrop (decisions 95, 96), fixed while the page
 * scrolls: kumkum red with leaf shadows, and the owner's lotus clusters
 * pinned exactly to the top-right and bottom-left corners of the screen,
 * whatever its shape. Full strength on the wedding website. In the organiser
 * app the red is under an ivory wash, so text placed straight on the page
 * keeps its contrast, and the lotuses are softened.
 */
export function LotusBackdrop({
  washed = false,
  className,
  children,
}: {
  washed?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`relative isolate min-h-dvh ${washed ? "bg-bg" : "bg-kumkum"} ${className ?? ""}`}
    >
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 overflow-hidden bg-kumkum"
      >
        <Image
          src={texture}
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
        {washed && <div className="absolute inset-0 bg-bg/80" />}
        <Image
          src={topRight}
          alt=""
          priority
          sizes="360px"
          className={`${cornerClass} top-0 right-0 ${washed ? "opacity-60" : ""}`}
        />
        <Image
          src={bottomLeft}
          alt=""
          priority
          sizes="360px"
          className={`${cornerClass} bottom-0 left-0 ${washed ? "opacity-60" : ""}`}
        />
      </div>
      {children}
    </div>
  );
}
