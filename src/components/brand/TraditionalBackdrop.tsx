import Image, { type StaticImageData } from "next/image";

import banana from "../../../public/brand/banana-plant.webp";
import frameLeft from "../../../public/brand/frame-left.webp";
import frameRight from "../../../public/brand/frame-right.webp";
import ganesha from "../../../public/brand/ganesha-pots.webp";
import kolamImage from "../../../public/brand/kolam.webp";
import parrot from "../../../public/brand/parrot.webp";
import redWeave from "../../../public/brand/red-weave.jpg";
import lotus from "../../../public/brand/white-lotus.webp";

/** The kolam, red cloth with a white pattern (decision 98). */
export const kolam = kolamImage;

/**
 * The owner's ornaments and where each sits on the screen, after their
 * design (decision 98). Listed back to front. Sizes use the screen's width
 * and height so the arrangement holds on a phone and on a wide monitor.
 */
const ornaments: { src: StaticImageData; className: string; app?: boolean }[] =
  [
    // Top: the banana-leaf and jasmine frame on the left, the brass lamp and
    // jasmine on the right, each with its gold rail running down the side.
    {
      src: frameLeft,
      className:
        "top-0 left-0 h-[72dvh] w-auto max-w-[30vw] object-contain object-left-top",
    },
    {
      src: frameRight,
      className:
        "top-0 right-0 h-[72dvh] w-auto max-w-[18vw] object-contain object-right-top",
    },
    // The kolam on the screen's edges (the website has it on its red panel).
    {
      src: kolam,
      app: true,
      className: "top-[26dvh] left-0 w-[min(12vw,110px)] -scale-x-100 h-auto",
    },
    {
      src: kolam,
      app: true,
      className: "right-0 bottom-[30dvh] w-[min(12vw,110px)] h-auto",
    },
    // Bottom left: the banana plant, with Ganesha and the brass pots of
    // lotuses in front.
    {
      src: banana,
      className: "bottom-0 -left-[4vw] w-[min(46vw,440px)] h-auto",
    },
    {
      src: ganesha,
      className: "bottom-0 left-[1vw] w-[min(27vw,250px)] h-auto",
    },
    // Bottom right: two white lotuses.
    {
      src: lotus,
      className:
        "right-[min(15vw,150px)] -bottom-[3dvh] w-[min(12vw,115px)] h-auto",
    },
    {
      src: lotus,
      className: "right-[2vw] bottom-0 w-[min(17vw,165px)] h-auto",
    },
    // Parrots: by the lamp, on the left facing in, and above the lotuses.
    {
      src: parrot,
      className:
        "top-[14dvh] right-[min(19vw,130px)] w-[min(11vw,96px)] h-auto",
    },
    {
      src: parrot,
      className: "top-[54dvh] left-[2vw] w-[min(9vw,84px)] -scale-x-100 h-auto",
    },
    {
      src: parrot,
      className:
        "right-[2vw] bottom-[min(28vw,250px)] w-[min(9vw,84px)] h-auto",
    },
  ];

/**
 * The traditional backdrop (decision 98), fixed while the page scrolls: the
 * owner's ivory paper with their ornaments around the edges. The images are
 * served exactly as supplied (`unoptimized`), so nothing loses clarity. In
 * the organiser app the ornaments are softened so text near them stays easy
 * to read; the kolam pieces show on the screen's edges there, while the
 * wedding website places them on its red panel.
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
        {ornaments
          .filter((ornament) => soft || !ornament.app)
          .map((ornament, index) => (
            <Image
              key={index}
              src={ornament.src}
              alt=""
              unoptimized
              priority
              className={`absolute ${ornament.className} ${soft ? "opacity-75" : ""}`}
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
