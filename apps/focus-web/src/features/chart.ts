/**
 * The goal page's chart, as plain geometry: the logged values as a line (or
 * weekly bars) against the pace line, scaled into a width × height box.
 * GoalChart.tsx draws it with react-native-svg.
 */
import type { GoalProgressDto } from "@trevana/focus-contracts";

export interface ChartGeometry {
  /** SVG path for the values ("M x y L x y ..."), or "" with fewer than 1 point. */
  line: string;
  /** Points to mark, in box coordinates. */
  dots: { x: number; y: number }[];
  /** The pace line from its start to its end, or null. */
  pace: { x1: number; y1: number; x2: number; y2: number } | null;
  /** The value range shown, bottom to top. */
  min: number;
  max: number;
}

const dayNumber = (date: string) =>
  Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86_400_000;

export function chartGeometry(
  progress: Pick<GoalProgressDto, "series" | "paceLine">,
  width: number,
  height: number,
  pad = 8,
): ChartGeometry | null {
  const points = progress.series;
  const pace = progress.paceLine;
  if (points.length === 0 && !pace) return null;

  const dates = [...points.map((p) => p.date), ...(pace ? [pace.from.date, pace.to.date] : [])].map(
    dayNumber,
  );
  const values = [...points.map((p) => p.value), ...(pace ? [pace.from.value, pace.to.value] : [])];
  const x0 = Math.min(...dates);
  const x1 = Math.max(...dates);
  // Everything on one day (a goal's first days, or a weekly goal's first
  // week) is a single point: nothing worth drawing yet.
  if (x1 === x0) return null;
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  // A little room above and below.
  const span = max - min;
  min -= span * 0.08;
  max += span * 0.08;

  const sx = (d: string) => pad + ((dayNumber(d) - x0) / (x1 - x0)) * (width - 2 * pad);
  const sy = (v: number) => pad + (1 - (v - min) / (max - min)) * (height - 2 * pad);
  const round = (n: number) => Math.round(n * 10) / 10;

  const dots = points.map((p) => ({ x: round(sx(p.date)), y: round(sy(p.value)) }));
  return {
    line: dots.map((d, i) => `${i === 0 ? "M" : "L"} ${d.x} ${d.y}`).join(" "),
    dots,
    pace: pace
      ? {
          x1: round(sx(pace.from.date)),
          y1: round(sy(pace.from.value)),
          x2: round(sx(pace.to.date)),
          y2: round(sy(pace.to.value)),
        }
      : null,
    min,
    max,
  };
}
