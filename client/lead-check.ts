import { examples, advance } from "./simulation";
import { evaluate, line, match, Alerts } from "./risk";

const track = line(examples[0].points);
const hole = {
  id: 3,
  category: "Pothole",
  lat: 10.988,
  lon: 76.96,
  active: true,
  severity: 3,
  confidence: 0.95,
};
for (const wet of [false, true])
  for (const night of [false, true]) {
    const items = match(track, [hole]);
    const alerts = new Alerts();
    const distances: number[] = [];
    for (let sec = 0; sec < 40; sec++) {
      const fix = {
        ...track.sample(advance(0, 45, sec, track.total)),
        speed: 45,
        accuracy: 3,
      };
      const { warnings } = evaluate(track, items, fix, wet, night);
      const alert = alerts.next(warnings, sec * 1000);
      if (alert?.id === hole.id) distances.push(Math.round(alert.meters));
    }
    console.log({ wet, night, distances });
  }
