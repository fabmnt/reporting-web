import { cn } from "@/lib/utils";

import { useChristmasSeason } from "./useChristmasSeason";

const HEADER_BULBS = [
  { cx: 75, cy: 7.5, color: "#e6be63" },
  { cx: 150, cy: 9.5, color: "#e05a5a" },
  { cx: 225, cy: 7.5, color: "#57ba87" },
  { cx: 300, cy: 4.5, color: "#8ec5ee" },
  { cx: 375, cy: 7.5, color: "#e6be63" },
  { cx: 450, cy: 9.5, color: "#e05a5a" },
  { cx: 525, cy: 7.5, color: "#57ba87" },
  { cx: 600, cy: 4.5, color: "#e6be63" },
  { cx: 675, cy: 7.5, color: "#8ec5ee" },
  { cx: 750, cy: 9.5, color: "#e05a5a" },
  { cx: 825, cy: 7.5, color: "#57ba87" },
  { cx: 900, cy: 4.5, color: "#e6be63" },
  { cx: 975, cy: 7.5, color: "#e05a5a" },
  { cx: 1050, cy: 9.5, color: "#8ec5ee" },
  { cx: 1125, cy: 7.5, color: "#e6be63" },
] as const;

const CARD_BULBS = [
  { cx: 48, cy: 6.5, color: "#e6be63" },
  { cx: 112, cy: 8.5, color: "#e05a5a" },
  { cx: 180, cy: 4.5, color: "#57ba87" },
  { cx: 248, cy: 8.5, color: "#8ec5ee" },
  { cx: 312, cy: 6.5, color: "#e6be63" },
] as const;

/** Minimal string of warm twinkling holiday lights shown during Christmas season. */
export function ChristmasGarland({
  variant,
  className,
}: {
  variant: "header" | "card";
  className?: string;
}) {
  const isChristmas = useChristmasSeason();

  if (!isChristmas) return null;

  if (variant === "card") {
    return (
      <svg
        aria-hidden="true"
        data-testid="christmas-garland-card"
        className={cn(
          "pointer-events-none absolute inset-x-3 top-0 z-10 h-4.5 w-[calc(100%-1.5rem)]",
          className
        )}
        viewBox="0 0 360 18"
        preserveAspectRatio="none"
      >
        <path
          d="M0,1 Q90,14 180,2 Q270,14 360,1"
          fill="none"
          stroke="var(--christmas-wire)"
          strokeWidth="1.2"
        />
        {CARD_BULBS.map((bulb, index) => (
          <circle
            key={index}
            className="christmas-bulb"
            cx={bulb.cx}
            cy={bulb.cy}
            r="2.8"
            fill={bulb.color}
            style={{ color: bulb.color }}
          />
        ))}
      </svg>
    );
  }

  return (
    <div
      aria-hidden="true"
      data-testid="christmas-garland-header"
      className={cn("pointer-events-none relative h-0 overflow-visible", className)}
    >
      <svg className="block h-5 w-full" viewBox="0 0 1200 22" preserveAspectRatio="none">
        <path
          d="M0,1 Q150,15 300,2 Q450,15 600,2 Q750,15 900,2 Q1050,15 1200,1"
          fill="none"
          stroke="var(--christmas-wire)"
          strokeWidth="1.2"
        />
        {HEADER_BULBS.map((bulb, index) => (
          <circle
            key={index}
            className="christmas-bulb"
            cx={bulb.cx}
            cy={bulb.cy}
            r="3"
            fill={bulb.color}
            style={{ color: bulb.color }}
          />
        ))}
      </svg>
    </div>
  );
}
