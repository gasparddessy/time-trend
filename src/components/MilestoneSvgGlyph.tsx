import type { MilestoneGlyphId } from "../utils/milestoneGlyphs";

interface MilestoneSvgGlyphProps {
  glyph: MilestoneGlyphId;
  x: number;
  y: number;
  size?: number;
  color: string;
}

export function MilestoneSvgGlyph({
  glyph,
  x,
  y,
  size = 10,
  color,
}: MilestoneSvgGlyphProps) {
  const half = size / 2;
  return (
    <g
      transform={`translate(${(x - half).toFixed(1)}, ${(y - half).toFixed(1)})`}
      stroke={color}
      fill="none"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="0 0 16 16" overflow="visible">
        {glyph === "atom" && (
          <>
            <circle cx="8" cy="8" r="1.6" fill={color} stroke="none" />
            <ellipse cx="8" cy="8" rx="6.5" ry="2.6" />
            <ellipse cx="8" cy="8" rx="6.5" ry="2.6" transform="rotate(60 8 8)" />
            <ellipse cx="8" cy="8" rx="6.5" ry="2.6" transform="rotate(-60 8 8)" />
          </>
        )}
        {glyph === "bomb" && (
          <>
            <circle cx="7" cy="9" r="4.5" />
            <path d="M10.5 5.5L13.5 2.5" />
          </>
        )}
        {glyph === "rocket" && (
          <>
            <path d="M8 2L11 10L8 8.5L5 10Z" />
            <path d="M8 11V14" />
          </>
        )}
        {glyph === "spear" && <path d="M3 13L13 3M9 3H13V7" />}
        {glyph === "bow" && (
          <>
            <path d="M6 2.5C10.5 5 10.5 11 6 13.5" />
            <path d="M3 8H13.5" />
          </>
        )}
        {glyph === "musket" && <path d="M2 11L7 8L14 6" />}
        {glyph === "horse" && <path d="M3 12L4.5 7H10L12 3.5L14 5M10 7L11.5 12" />}
        {glyph === "wheat" && (
          <path d="M8 14V2.5M8 9.5L4.5 6.5M8 9.5L11.5 6.5M8 6L5 3.5M8 6L11 3.5" />
        )}
        {glyph === "bulb" && (
          <>
            <circle cx="8" cy="6.5" r="3.8" />
            <path d="M6 12H10M6.5 14H9.5" />
          </>
        )}
        {glyph === "flame" && (
          <path d="M8 2C12 6.5 12 11.5 8 14C4 11.5 4 6.5 8 2Z" />
        )}
        {glyph === "book" && (
          <>
            <rect x="2.5" y="3.5" width="11" height="9" rx="1" />
            <path d="M8 3.5V12.5" />
          </>
        )}
        {glyph === "chip" && (
          <>
            <rect x="4.5" y="4.5" width="7" height="7" rx="1" />
            <path d="M2 8H4.5M11.5 8H14M8 2V4.5M8 11.5V14" />
          </>
        )}
      </svg>
    </g>
  );
}
