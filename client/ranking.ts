import { Route, Hazard, line, match, valid } from "./risk";
export function rank(routes: Route[], hazards: Hazard[], wet: boolean) {
  const values = routes.map((route) => {
    const track = line(route.points),
      items = match(track, hazards),
      km = track.total / 1000;
    const factors = items
      .filter((h) => h.severity >= 2)
      .sort((a, b) => b.severity - a.severity);
    const exposure = items.reduce(
      (s, h) =>
        s +
        h.confidence *
          h.severity ** 2 *
          (/Closure|Accident|restriction/i.test(h.category) ? 2 : 1),
      0,
    );
    const score = Math.round(
      100 *
        (1 -
          Math.exp(
            -(exposure / 3 + km * 0.6 + route.seconds / 360 + (wet ? 12 : 0)) /
              100,
          )),
    );
    return {
      route,
      km,
      score,
      labels: [] as string[],
      explanation:
        [...new Set(factors.map((h) => h.category))].slice(0, 3).join(", ") ||
        "Distance and duration only",
    };
  });
  if (values.length) {
    const modes: Record<string, (v: (typeof values)[number]) => number> = {
      Fastest: (v) => v.route.seconds,
      Shortest: (v) => v.km,
      "Lower risk": (v) => v.score,
      Balanced: (v) => v.score + v.route.seconds / 60,
    };
    for (const [label, fn] of Object.entries(modes))
      values.reduce((a, b) => (fn(a) <= fn(b) ? a : b)).labels.push(label);
  }
  return values;
}
export function snapshot(route: Route, hazards: Hazard[], time = Date.now()) {
  const track = line(route.points);
  return {
    time,
    route,
    hazards: hazards
      .filter(
        (h) =>
          valid(h, time) &&
          track.project(h, h.direction).gap <= (h.radius || 30),
      )
      .map(
        ({
          id,
          lat,
          lon,
          category,
          severity,
          direction,
          active,
          expires,
          confidence,
          radius,
          description,
        }) => ({
          id,
          lat,
          lon,
          category,
          severity,
          direction,
          active,
          expires,
          confidence,
          radius,
          description,
        }),
      ),
  };
}
export function readCache(raw: string | null) {
  if (!raw) return;
  try {
    const x = JSON.parse(raw);
    line(x.route.points);
    return { ...x, hazards: x.hazards.filter((h: Hazard) => valid(h)) };
  } catch {
    return;
  }
}
const translations: Record<string, string[]> = {
  "Speed breaker": ["வேகத்தடை", "स्पीड ब्रेकर"],
  Pothole: ["சாலைப் பள்ளம்", "गड्ढा"],
  "Sharp curve": ["கூர்மையான வளைவு", "तीखा मोड़"],
  "Moderate curve": ["வளைவு", "मोड़"],
  "Hairpin bend": ["கொண்டை ஊசி வளைவு", "बहुत तीखा मोड़"],
  Closure: ["சாலை மூடல்", "सड़क बंद"],
  Construction: ["சாலைப் பணி", "सड़क का काम"],
  Waterlogging: ["தண்ணீர் தேக்கம்", "जलभराव"],
  "School zone": ["பள்ளி பகுதி", "स्कूल क्षेत्र"],
  "Speed restriction": ["வேக வரம்பு", "गति सीमा"],
};
export function voice(category: string, language: string) {
  const t = translations[category];
  if (language === "Tamil")
    return "முன்னால் " + (t?.[0] || "ஆபத்து") + ". கவனமாக செல்லவும்.";
  if (language === "Hindi")
    return "आगे " + (t?.[1] || "खतरा") + " है। सावधानी से चलें।";
  return category + " ahead. Proceed with caution.";
}
