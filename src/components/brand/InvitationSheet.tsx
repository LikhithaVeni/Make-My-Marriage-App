import Image, { type StaticImageData } from "next/image";

import banana from "../../../public/brand/banana-plant.webp";
import frame from "../../../public/brand/frame.webp";
import ganesha from "../../../public/brand/ganesha-pots.webp";
import kolam from "../../../public/brand/kolam.webp";
import parrot from "../../../public/brand/parrot.webp";
import redWeave from "../../../public/brand/red-weave.jpg";
import lotus from "../../../public/brand/white-lotus.webp";

/**
 * Every piece's place on the sheet, measured from the owner's full design
 * (1152 × 2048 px) and given in `cqw`, hundredths of the sheet's width, so
 * the arrangement is the same on a phone and on a laptop (decision 99).
 * Pieces at the top are measured from the top, the rest from the bottom, so
 * a longer page only makes the red panel longer. Listed back to front.
 */
const pieces: { src: StaticImageData; className: string }[] = [
  // Banana leaves and jasmine top left, the brass lamp and jasmine top
  // right, gold rails down both sides: one image, as supplied.
  { src: frame, className: "top-0 left-0 w-[97.7cqw]" },
  // Bottom left: the banana plant behind Ganesha and the brass pots.
  { src: banana, className: "bottom-0 -left-[30cqw] w-[84cqw]" },
  { src: ganesha, className: "bottom-0 left-0 w-[33.4cqw]" },
  // Bottom right: a small and a large white lotus.
  { src: lotus, className: "right-[15.4cqw] -bottom-[2cqw] w-[12.6cqw]" },
  { src: lotus, className: "right-[0.6cqw] bottom-0 w-[17.4cqw]" },
  // Parrots: by the lamp, on the left facing in, above the lotuses.
  { src: parrot, className: "top-[9.5cqw] left-[70.3cqw] w-[16cqw]" },
  {
    src: parrot,
    className: "bottom-[67.5cqw] left-[5.2cqw] w-[13cqw] -scale-x-100",
  },
  { src: parrot, className: "right-[1cqw] bottom-[21.5cqw] w-[11.3cqw]" },
];

/**
 * The owner's invitation design as a page (decision 99): the red woven panel, on the maroon cloth page, framed by their ornaments, each from its own
 * image and served as supplied (`unoptimized`) so nothing loses clarity.
 * The content sits on the red panel, above the ornaments; text on it is
 * ivory. The sheet is at most 640 px wide, centred on the page.
 */
export function InvitationSheet({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-maroon">
      {/* The whole page is the owner's red cloth, softened over deep maroon. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-70"
        style={{
          backgroundImage: `url(${redWeave.src})`,
          backgroundSize: "1128px auto",
        }}
      />
      <div className="@container relative isolate mx-auto w-full max-w-160">
        {/* The red woven panel, inset as in the design, with its kolam top
            left (mirrored) and bottom right, in the cloth's full red so it
            stands out from the maroon page. */}
        <div
          aria-hidden="true"
          className="absolute inset-x-[10.8cqw] top-[18.2cqw] bottom-[18.3cqw] -z-10 bg-kumkum shadow-2xl"
          style={{
            backgroundImage: `url(${redWeave.src})`,
            backgroundSize: "1128px auto",
          }}
        >
          <Image
            src={kolam}
            alt=""
            unoptimized
            priority
            className="absolute top-[14.8cqw] left-[0.5cqw] h-auto w-[17.8cqw] -scale-x-100"
          />
          <Image
            src={kolam}
            alt=""
            unoptimized
            priority
            className="absolute right-0 bottom-[8.4cqw] h-auto w-[22.6cqw]"
          />
        </div>
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          {pieces.map((piece, index) => (
            <Image
              key={index}
              src={piece.src}
              alt=""
              unoptimized
              priority
              className={`absolute h-auto ${piece.className}`}
            />
          ))}
        </div>
        {/* Content on the panel, clear of the top ornaments. */}
        <div className="mx-[10.8cqw] mt-[18.2cqw] mb-[18.3cqw] px-[5cqw] pt-[22cqw] pb-[30cqw]">
          {children}
        </div>
      </div>
    </div>
  );
}
