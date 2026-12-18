import { Route } from "./risk";
const start = { lat: 10.9919, lon: 76.96 },
  end = { lat: 10.658, lon: 77.008 };
export const examples: Route[] = [
  {
    name: "Simulation • direct",
    simulation: true,
    seconds: 3150,
    points: [
      start,
      { lat: 10.98, lon: 76.96 },
      { lat: 10.91, lon: 76.97 },
      { lat: 10.82, lon: 76.995 },
      end,
    ],
  },
  {
    name: "Simulation • west",
    simulation: true,
    seconds: 3800,
    points: [start, { lat: 10.98, lon: 76.94 }, { lat: 10.8, lon: 76.93 }, end],
  },
];
export function advance(
  position: number,
  speed: number,
  seconds: number,
  total: number,
  paused = false,
) {
  return Math.min(total, position + (paused ? 0 : (speed / 3.6) * seconds));
}
