import { examples, advance } from "./simulation";
import { api } from "./api";
import { cache, cached } from "./cache";
import * as Speech from "expo-speech";
import { snapshot, rank, voice } from "./ranking";
import React, { useEffect, useMemo, useState, useRef } from "react";
import * as Location from "expo-location";
import { Card, B, Row, T, Field, Choices } from "./ui";
import { MapPanel } from "./Map";
import {
  config,
  Fix,
  Route,
  evaluate,
  match,
  line,
  distance,
  Alerts,
} from "./risk";
import { weather, parsePoint, routes } from "./services";
export default function Ride({ home, data, run, M, nav, s, lock }: any) {
  const [origin, O] = useState(""),
    [dest, D] = useState(""),
    [choices, C] = useState<Route[]>([]),
    [route, R] = useState<Route>(),
    [fix, F] = useState<Fix>(),
    [climate, W] = useState<any>(),
    [moving, A] = useState(false);
  const [language, Lang] = useState("English"),
    gate = useRef(new Alerts());
  const track = useMemo(() => route && line(route.points), [route]);
  const [paused, Pause] = useState(false),
    [speed, Speed] = useState(45),
    pos = useRef(0);
  useEffect(() => {
    if (!moving || !route?.simulation || paused || !track) return;
    const id = setInterval(() => {
      pos.current = advance(pos.current, speed, 1, track.total);
      F({ ...track.sample(pos.current), accuracy: 3, speed });
      if (pos.current >= track.total) Pause(true);
    }, 1000);
    return () => clearInterval(id);
  }, [moving, route, paused, track, speed]);
  const gps = useRef<Location.LocationSubscription | null>(null);
  const stats = useRef({
    start: 0,
    warnings: [] as string[],
    violations: new Set<string>(),
    first: -1,
    km: 0,
  });
  function begin() {
    M("");
    lock(true);
    stats.current = {
      start: Date.now(),
      warnings: [],
      violations: new Set(),
      first: -1,
      km: 0,
    };
    A(true);
  }
  function finish() {
    stop();
    const z = stats.current;
    run(async () => {
      await api("/rides", {
        km: z.km,
        seconds: Math.round((Date.now() - z.start) / 1000),
        simulation: !!route?.simulation,
        warnings: z.warnings,
        violations: z.violations.size,
      });
      M("Ride saved");
    });
  }
  function stop() {
    Pause(false);
    lock(false);
    Speech.stop();
    gate.current = new Alerts();
    gps.current?.remove();
    gps.current = null;
    A(false);
  }
  useEffect(() => () => gps.current?.remove(), []);
  const hazards = useMemo(
    () => [
      ...data.hazards.filter((x: any) => x.active),
      ...data.alerts.map((x: any) => ({
        ...x,
        id: "alert" + x.id,
        active: true,
        confidence: 1,
      })),
    ],
    [data],
  );

  const items = useMemo(
    () => (track ? match(track, hazards) : []),
    [track, hazards],
  );
  const risk =
    track && fix
      ? evaluate(
          track,
          items,
          fix,
          !!climate?.wet,
          new Date().getHours() >= 18 || new Date().getHours() < 6,
        )
      : undefined;
  useEffect(() => {
    if (!moving || !risk || paused) return;
    const z = stats.current;
    if (!risk.unreliable) {
      if (z.first < 0) z.first = risk.progress;
      z.km = Math.max(z.km, (risk.progress - z.first) / 1000);
    }
    if (Date.now() - z.start > 7200000)
      M("Two hours elapsed. Consider a rest stop.");
    for (const x of risk.warnings)
      if (
        x.category === "Speed restriction" &&
        Number(x.description) > 0 &&
        fix &&
        fix.speed > Number(x.description) &&
        x.meters < 15
      )
        z.violations.add(String(x.id));
    const h = gate.current.next(risk.warnings);
    if (h) z.warnings.push(h.category);
    if (h)
      Speech.speak(voice(h.category, language), {
        language:
          language === "Tamil"
            ? "ta-IN"
            : language === "Hindi"
              ? "hi-IN"
              : "en-IN",
        onDone: () => {
          if (__DEV__) console.info("RoadNexus speech completed", language);
        },
        onError: () => M("Voice unavailable. Check device language packs."),
      });
  }, [fix, items, moving, paused]);
  useEffect(
    () => () => {
      Speech.stop();
    },
    [],
  );
  useEffect(() => {
    if (route && !data.cached)
      cache(snapshot(route, hazards))
        .then(() =>
          M((previous: string) =>
            previous === "Offline cache unavailable" ? "" : previous,
          ),
        )
        .catch(() => M("Offline cache unavailable"));
  }, [route, hazards]);
  useEffect(() => {
    if (data.cached)
      cached()
        .catch(() => undefined)
        .then((x) => {
          if (x) {
            C([x.route]);
            R(x.route);
          }
        });
  }, []);
  const ranked = useMemo(
    () => rank(choices, hazards, !!climate?.wet),
    [choices, hazards, climate],
  );
  async function locate(start = false) {
    if (!(await Location.requestForegroundPermissionsAsync()).granted)
      throw Error("GPS permission denied. Enter coordinates to plan.");
    const update = ({ coords: c }: Location.LocationObject) => {
      const p = {
        lat: c.latitude,
        lon: c.longitude,
        accuracy: c.accuracy ?? 100,
        speed: Math.max(0, c.speed || 0) * 3.6,
        heading: c.heading == null || c.heading < 0 ? null : c.heading,
      };
      F(p);
      if (!start) O(p.lat + "," + p.lon);
    };
    if (start) {
      F(undefined);
      stop();
      gps.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 1000,
          distanceInterval: 3,
        },
        update,
        (err) => {
          F(undefined);
          M(err);
        },
      );
      begin();
    } else {
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      update(loc);
      W(await weather({ lat: loc.coords.latitude, lon: loc.coords.longitude }));
    }
  }
  const nearby = fix
    ? hazards.filter((x: any) => distance(x, fix) < (x.radius || 3000))
    : hazards;
  return (
    <>
      {moving && route?.simulation && (
        <Card>
          <T bold>SIMULATION • Coimbatore to Pollachi</T>
          <Row>
            <B on={() => Pause(!paused)}>{paused ? "Resume" : "Pause"}</B>
            <B soft on={() => Speed(Math.max(5, speed - 10))}>
              −10
            </B>
            <T>{speed} km/h</T>
            <B soft on={() => Speed(Math.min(105, speed + 10))}>
              +10
            </B>
          </Row>
        </Card>
      )}
      {moving && (
        <Card>
          <T bold size={40}>
            {fix ? Math.round(fix.speed) + " km/h" : "Waiting for GPS"}
          </T>
          {fix && (
            <T>
              {fix.heading == null
                ? "Heading unavailable"
                : "Heading " + fix.heading.toFixed(0) + "°"}{" "}
              • GPS ±{fix.accuracy.toFixed(0)} m
            </T>
          )}
          {!risk || risk.unreliable ? (
            <T bold>
              {!fix
                ? "Waiting for the first location fix"
                : fix.accuracy > config.maxError
                  ? "GPS accuracy too low for warnings"
                  : "Route or travel direction does not match. Warnings paused."}
            </T>
          ) : (
            <>
              <T>
                {(risk.progress / 1000).toFixed(2)} /{" "}
                {((track?.total || 0) / 1000).toFixed(2)} km
              </T>
              {risk.warnings.slice(0, 2).map((x) => (
                <T key={x.id} size={21} bold>
                  {x.risk} • {Math.round(x.meters)} m • {x.reason}
                </T>
              ))}
            </>
          )}
          <B red on={finish}>
            End ride
          </B>
        </Card>
      )}
      <MapPanel
        pins={hazards}
        at={fix}
        path={route?.points}
        follow={moving}
        onPick={(p) => {
          if (!moving && !home) (origin ? D : O)(p.lat + "," + p.lon);
        }}
      />
      {!moving && (
        <>
          {route?.simulation && (
            <B
              soft
              on={() =>
                W(
                  climate?.wet
                    ? { wet: false, label: "Simulated dry weather" }
                    : { wet: true, label: "Simulated rain" },
                )
              }
            >
              Toggle simulated rain
            </B>
          )}
          <Card>
            <T bold>
              {fix ? fix.lat.toFixed(5) + ", " + fix.lon.toFixed(5) : "GPS off"}{" "}
              · {climate?.label || "Weather unavailable"}
            </T>
            <T>
              {nearby.length} {fix ? "nearby" : "registered"} hazards and alerts
            </T>
            <B icon="locate" on={() => run(() => locate())}>
              Use GPS & fetch local weather
            </B>
            {nearby
              .filter((x: any) => x.message)
              .map((x: any) => (
                <T bold key={x.id}>
                  {x.category} • {x.message}
                </T>
              ))}
          </Card>
          {!home && (
            <>
              {s.demo && (
                <Card>
                  <T bold>Hackathon simulation</T>
                  <T>
                    Illustrative Coimbatore–Pollachi paths. Uses demo records.
                  </T>
                  <B
                    on={() => {
                      W({ label: "Simulated dry weather", wet: false });
                      F(undefined);
                      C(examples);
                      R(examples[0]);
                    }}
                  >
                    Load demo routes
                  </B>
                </Card>
              )}
              <Card>
                <T bold>Tap map for origin, then destination</T>
                <Field label="From • latitude, longitude" v={origin} set={O} />
                <Field label="To • latitude, longitude" v={dest} set={D} />
                <B
                  on={() =>
                    run(async () => {
                      const paths = await routes(
                        parsePoint(origin),
                        parsePoint(dest),
                      );
                      W(undefined);
                      C(paths);
                      R(paths[0]);
                      W(await weather(parsePoint(origin)));
                    })
                  }
                >
                  Compare driving routes
                </B>
              </Card>
              <Choices
                items={["English", "Tamil", "Hindi"]}
                v={language}
                set={Lang}
              />
              {ranked.map(({ route: x, labels, score, km, explanation }) => (
                <Card key={x.name}>
                  <B soft={x !== route} on={() => R(x)}>
                    {x.name} · {km.toFixed(1)} km · {Math.round(x.seconds / 60)}{" "}
                    min
                  </B>
                  <T bold>{labels.join(" / ")}</T>
                  <T>
                    Estimated risk {score}/100 • {explanation}
                    {climate?.wet ? " • precipitation" : ""}
                  </T>
                </Card>
              ))}
              {route && (
                <T muted>
                  Prototype estimates among available routes. Conditions and
                  restrictions may change.
                </T>
              )}
              {route?.simulation ? (
                <B
                  on={() => {
                    if (!track) return;
                    pos.current = 0;
                    Pause(false);
                    F({ ...track.sample(0), accuracy: 3, speed });
                    begin();
                  }}
                >
                  Start simulation
                </B>
              ) : (
                route && (
                  <B on={() => run(() => locate(true))}>Start GPS ride</B>
                )
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
