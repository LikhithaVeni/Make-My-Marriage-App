import Image, { type StaticImageData } from "next/image";

import bottomLeft from "../../../public/brand/ornament-bottom-left.webp";
import bottomRight from "../../../public/brand/ornament-bottom-right.webp";
import topLeft from "../../../public/brand/ornament-top-left.webp";
import topRight from "../../../public/brand/ornament-top-right.webp";
import redWeave from "../../../public/brand/red-weave.jpg";

const corners: [StaticImageData, string][] = [
  [topLeft, "top-0 left-0 object-left-top"],
  [topRight, "top-0 right-0 object-right-top"],
  [bottomLeft, "bottom-0 left-0 object-left-bottom"],
  [bottomRight, "bottom-0 right-0 object-right-bottom"],
];

/**
 * The traditional backdrop (decision 98), fixed while the page scrolls: the
 * owner's ivory paper with its ornaments pinned to the four corners of the
 * screen, whatever its shape (banana leaves and jasmine, the brass lamp and
 * a parrot, Ganesha with brass pots of lotuses, white lotuses). Each corner
 * takes at most about half the screen's height and a third of its width. In
 * the organiser app the ornaments are softened so text near them stays easy
 * to read.
 */
export function TraditionalBackdrop({
  soft = false,
  className,
  children,
}: {
  soft?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`relative isolate min-h-dvh bg-paper ${className ?? ""}`}>
      <div aria-hidden="true" className="fixed inset-0 -z-10 overflow-hidden">
        {corners.map(([src, place]) => (
          <Image
            key={place}
            src={src}
            alt=""
            priority
            sizes="(min-width: 768px) 260px, 33vw"
            className={`absolute h-[48dvh] w-auto max-w-[33vw] object-contain ${place} ${soft ? "opacity-70" : ""}`}
          />
        ))}
      </div>
      {children}
    </div>
  );
}

/**
 * The red woven panel from the owner's image (decision 98), for content on
 * the wedding website: kumkum red cloth, tiled so it stays crisp at any
 * length. Text on it is ivory.
 */
export const redWeaveStyle: React.CSSProperties = {
  backgroundImage: `url(${redWeave.src})`,
  backgroundSize: "440px auto",
};
