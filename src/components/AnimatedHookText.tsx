import { useEffect, useState } from "react";
import {
  computeHookMotionFrame,
  HOOK_MOTION_MAX_MS,
} from "../utils/hookMotion";

interface AnimatedHookTextProps {
  text: string;
  /** Change this key (e.g. story.id) to replay the once-per-story reveal */
  storyKey: string;
  accentColor?: string;
  className?: string;
}

export function AnimatedHookText({
  text,
  storyKey,
  accentColor = "#C2410C",
  className = "",
}: AnimatedHookTextProps) {
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
  const [elapsedMs, setElapsedMs] = useState(() =>
    reducedMotion ? HOOK_MOTION_MAX_MS : 0
  );

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      setElapsedMs(HOOK_MOTION_MAX_MS);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    setElapsedMs(0);

    const tick = (now: number) => {
      const next = now - start;
      if (next >= HOOK_MOTION_MAX_MS) {
        setElapsedMs(HOOK_MOTION_MAX_MS);
        return;
      }
      setElapsedMs(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [storyKey, reducedMotion]);

  const frame = computeHookMotionFrame(text, elapsedMs, reducedMotion);

  return (
    <span className={className}>
      {frame.words.map((w, idx) => (
        <span
          key={`${storyKey}-${idx}`}
          style={{
            opacity: w.opacity,
            transform: `translateY(${w.translateY}px)`,
            display: "inline-block",
            marginRight: idx < frame.words.length - 1 ? "0.24em" : 0,
            position: "relative",
          }}
        >
          {w.text}
          {w.isUnderlinePhrase && frame.underlineProgress > 0.01 && (
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: "-2px",
                height: "2px",
                backgroundColor: accentColor,
                transformOrigin: "left center",
                transform: `scaleX(${frame.underlineProgress})`,
                opacity: 0.85,
              }}
            />
          )}
        </span>
      ))}
    </span>
  );
}
