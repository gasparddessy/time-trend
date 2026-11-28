import { Fragment } from "react";

const SUP_TO_ASCII: Record<string, string> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁻": "-",
};

function decodeSup(sup: string): string {
  return sup
    .split("")
    .map((c) => SUP_TO_ASCII[c] ?? c)
    .join("");
}

/**
 * Renders text inside an SVG <text> element using real SVG <tspan> superscripts
 * instead of Unicode superscript glyphs so powers of ten stay razor-sharp at 2x.
 */
export function SvgPowerText({ text }: { text: string }) {
  const parts = text.split(/(10[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+|10\^-?\d+)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (part.startsWith("10^")) {
          return (
            <Fragment key={idx}>
              10
              <tspan baselineShift="super" fontSize="72%">
                {part.slice(3)}
              </tspan>
            </Fragment>
          );
        }
        if (part.startsWith("10") && /[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+$/.test(part.slice(2))) {
          return (
            <Fragment key={idx}>
              10
              <tspan baselineShift="super" fontSize="72%">
                {decodeSup(part.slice(2))}
              </tspan>
            </Fragment>
          );
        }
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </>
  );
}
