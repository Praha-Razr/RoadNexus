import { OfficialTools, Personal } from "./Tools";
import { cached } from "./cache";
import Ride from "./Ride";
import { MapPanel } from "./Map";
import React, { useState, useEffect } from "react";
import {
  View,
  Pressable,
  ScrollView,
  useWindowDimensions,
  Image,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { api, base, Session, restore } from "./api";
import { B, T, Field, Card, Row, Choices, Theme, light, dark } from "./ui";
const adminPages = [
  "Overview",
  "Road Hazards",
  "Citizen Reports",
  "Maintenance",
  "Departments",
  "Safety Heatmap",
  "Sign Registry",
  "Broadcasts",
  "Audit Logs",
  "Settings",
];
const riderPages = ["Home", "Navigate", "Report", "Activity", "Profile"];
const icons: any = [
  "grid",
  "warning",
  "chatbubbles",
  "construct",
  "business",
  "map",
  "trail-sign",
  "megaphone",
  "list",
  "settings",
];
const point = { lat: 10.99, lon: 76.96 };
import { upload, pick } from "./uploads";
export default function Portal({
  s,
  logout,
}: {
  s: Session;
  logout: () => void;
}) {
  const admin = s.role === "authority",
    pages = admin ? adminPages : riderPages,
    wide = useWindowDimensions().width >= 950;
  const [page, go] = useState(pages[0]),
    [night, toggle] = useState(false),
    [data, D] = useState<any>(),
    [message, M] = useState(""),
    [q, Q] = useState(""),
    [selected, S] = useState<any>(),
    [creating, C] = useState(false),
    [logs, L] = useState<any[]>([]);
  const [riding, lock] = useState(false),
    [sos, SOS] = useState(false);
  const t = night ? dark : light;
  const [offline, Offline] = useState(0);
  async function reload() {
    try {
      const d = await api("/feed");
      if (admin) d.signs = await api("/signs");
      else Object.assign(d, await api("/personal"));
      D(d);
      if (admin) L(await api("/audit"));
      Offline(0);
      M((previous) =>
        previous === "Network request failed" || previous === "Failed to fetch"
          ? ""
          : previous,
      );
    } catch (e) {
      Offline((x) => x || Date.now());
      throw e;
    }
  }
  async function run(action: () => Promise<any>) {
    M("");
    try {
      await action();
    } catch (e: any) {
      M(e.message);
    }
  }
  useEffect(() => {
    let ws: WebSocket,
      done = false;
    async function connect() {
      const auth = await restore();
      if (done || !auth) return;
      ws = new WebSocket(base.replace(/^http/, "ws") + "/live");
      ws.onopen = () => ws.send(auth.access);
      ws.onmessage = () => {
        reload().catch(() => {});
      };
    }
    async function sync(first = false) {
      try {
        await reload();
        if (!done && (!ws || ws.readyState === 3)) await connect();
      } catch (e: any) {
        if (first && !admin) {
          const x = await cached().catch(() => undefined);
          if (x) {
            D({
              cached: x.time,
              hazards: x.hazards,
              alerts: [],
              categories: [],
            });
            go("Navigate");
            return;
          }
        }
        if (first) M(e.message);
      }
    }
    sync(true);
    const ping = setInterval(() => {
      if (ws?.readyState === 1) ws.send("ping");
    }, 2500);
    const id = setInterval(() => sync(), 15000);
    return () => {
      done = true;
      clearInterval(ping);
      clearInterval(id);
      ws?.close();
    };
  }, []);
  function nav(p: string) {
    if (riding) {
      M("End the ride before switching screens.");
      return;
    }
    SOS(false);
    go(p);
    S(null);
    C(false);
    Q("");
    M("");
  }
  const all: any[] = data?.hazards || [],
    active = all.filter((x) => x.active),
    reports = all.filter((x) => x.source === "Citizen"),
    pending = reports.filter((x) =>
      ["Reported", "Under Verification"].includes(x.status),
    ),
    resolved = reports.filter((x) => x.status === "Resolved");
  const list = (
    page === "Citizen Reports"
      ? reports
      : page === "Maintenance"
        ? active
        : page === "Activity"
          ? all.filter((x) => x.mine)
          : all
  ).filter((x) =>
    [x.road, x.category, x.status, x.id]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  const current = all.find((x) => x.id === selected);
  const menu = pages.map((p, i) => (
    <Pressable
      key={p}
      onPress={() => nav(p)}
      style={{
        flexDirection: admin ? "row" : "column",
        flex: admin ? undefined : 1,
        alignItems: "center",
        justifyContent: admin ? "flex-start" : "center",
        padding: admin ? 13 : 4,
        minHeight: 50,
        gap: 6,
        backgroundColor: p === page ? "#b9ed78" : "transparent",
        borderRadius: 12,
      }}
    >
      <Ionicons
        name={
          admin
            ? icons[i]
            : (["home", "navigate", "add-circle", "pulse", "person"][i] as any)
        }
        size={21}
        color={p === page ? "#12332c" : "white"}
      />
      <T size={admin ? 14 : 11} color={p === page ? "#12332c" : "white"} bold>
        {p}
      </T>
    </Pressable>
  ));
  const brand = (
    <Row>
      <Ionicons name="navigate-circle" color="#b9ed78" size={32} />
      <T bold color="white" size={22}>
        RoadNexus
      </T>
    </Row>
  );
  const graph = (items: any[], key: string) => (
    <Card>
      <T bold>Hazards by {key}</T>
      {Array.from(new Set(items.map((x) => x[key]))).map((k) => {
        let n = items.filter((x) => x[key] === k).length;
        return (
          <View key={k} style={{ gap: 5 }}>
            <T>
              {k} · {n}
            </T>
            <View
              style={{
                height: 8,
                borderRadius: 5,
                backgroundColor: "#26947e",
                width: ((100 * n) / items.length + "%") as any,
              }}
            />
          </View>
        );
      })}
    </Card>
  );
  const overview = page === "Overview",
    home = page === "Home",
    settings = ["Settings", "Profile"].includes(page);
  const props = { admin, data, run, M, reload, nav, s, lock };
  return (
    <Theme.Provider value={t}>
      <StatusBar barStyle="light-content" />
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: "#092c32",
          flexDirection: admin && wide ? "row" : "column",
        }}
      >
        {admin && wide ? (
          <View style={{ width: 234, padding: 18, gap: 6, paddingTop: 30 }}>
            {brand}
            <T color="#b8cfcf" size={13}>
              ROAD SAFETY COMMAND CENTRE
            </T>
            <View style={{ height: 16 }} />
            {menu}
          </View>
        ) : (
          <View style={{ padding: 12, gap: 8 }}>
            {brand}
            {admin && <ScrollView horizontal>{menu}</ScrollView>}
          </View>
        )}
        <ScrollView
          key={page}
          style={{ flex: 1, backgroundColor: t.bg }}
          contentContainerStyle={{ alignItems: "center" }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 1280,
              padding: wide ? 28 : 14,
              gap: 15,
            }}
          >
            <Row>
              <View style={{ flex: 1 }}>
                <T muted bold size={12}>
                  {s.demo ? "DEMO  /  " : ""}
                  {admin
                    ? (data?.district || "Authority") + " • Command centre"
                    : "RIDER"}
                </T>
                <T size={28} bold>
                  {page}
                </T>
              </View>
              {admin && (
                <B
                  icon="add"
                  on={() => {
                    nav("Road Hazards");
                    C(true);
                  }}
                >
                  Add hazard
                </B>
              )}
              <B soft icon="refresh" on={() => run(reload)}>
                Sync
              </B>
            </Row>
            {!!offline && !data?.cached && (
              <Card>
                <T bold>
                  Sync unavailable since{" "}
                  {new Date(offline).toLocaleTimeString()}. Live status may be
                  stale.
                </T>
              </Card>
            )}
            {data?.cached && (
              <Card>
                <T bold>
                  Offline • saved{" "}
                  {Math.floor((Date.now() - data.cached) / 60000)} min ago. No
                  live changes or offline tiles.
                </T>
              </Card>
            )}
            {!!message && (
              <Card>
                <T bold>{message}</T>
              </Card>
            )}
            {settings && (
              <Card>
                <T>{s.role} account</T>
                <B on={() => toggle(!night)}>{night ? "Light" : "Dark"} mode</B>
                <B red on={logout}>
                  Sign out
                </B>
              </Card>
            )}
            {data && (
              <>
                {overview && (
                  <>
                    <Row>
                      {[
                        ["Registered", all.length],
                        ["Active", active.length],
                        ["Pending review", pending.length],
                        [
                          "Verified",
                          all.filter((x) => x.status === "Verified").length,
                        ],
                        ["Resolved", resolved.length],
                        [
                          "High priority",
                          active.filter((x) => x.severity >= 3).length,
                        ],
                      ].map(([name, n]) => (
                        <View key={name} style={{ flexGrow: 1, minWidth: 132 }}>
                          <Card>
                            <T muted size={13}>
                              {name}
                            </T>
                            <T size={27} bold>
                              {n}
                            </T>
                          </Card>
                        </View>
                      ))}
                    </Row>
                    <T bold>
                      {reports.length
                        ? Math.round((100 * resolved.length) / reports.length) +
                          "% of complaints resolved"
                        : "No complaints"}
                      {resolved.length
                        ? " • Mean " +
                          (
                            resolved.reduce(
                              (a, x) =>
                                a +
                                (Date.parse(x.history[0].created) -
                                  Date.parse(x.created)),
                              0,
                            ) /
                            3600000 /
                            resolved.length
                          ).toFixed(1) +
                          " h"
                        : ""}
                    </T>
                  </>
                )}
                {["Sign Registry", "Broadcasts"].includes(page) && (
                  <OfficialTools key={page} {...props} page={page} />
                )}
                {(["Profile", "Activity"].includes(page) || (home && sos)) && (
                  <Personal key={"personal" + page} {...props} page={page} />
                )}
                {home && (
                  <Row>
                    <B icon="navigate" on={() => nav("Navigate")}>
                      Start ride
                    </B>
                    <B red on={() => SOS(!sos)}>
                      SOS
                    </B>
                  </Row>
                )}
                {(home || page === "Navigate") && (
                  <Ride key={page} {...props} home={home} />
                )}
                {(overview || page === "Safety Heatmap") && (
                  <MapPanel pins={active} heat={page === "Safety Heatmap"} />
                )}
                {home && <Personal {...props} page="Recent" />}
                {overview && graph(all, "category")}
                {page === "Departments" &&
                  data.departments.map((d: any) => (
                    <Card key={d.id}>
                      <T bold>{d.name}</T>
                      <T>
                        {data.performance.find((x: any) => x.dept === d.id)
                          ?.count || 0}{" "}
                        district complaints •{" "}
                        {data.performance.find((x: any) => x.dept === d.id)
                          ?.resolved || 0}{" "}
                        resolved
                      </T>
                    </Card>
                  ))}
                {(page === "Audit Logs" || overview) && (
                  <Card>
                    <T bold>Recent activity</T>
                    {logs.slice(0, overview ? 4 : 100).map((x) => (
                      <T key={x.id}>
                        #{x.uid} · {x.action} · {x.detail} · {x.created} UTC
                      </T>
                    ))}
                  </Card>
                )}
                {(creating || page === "Report") && !data.cached && (
                  <Editor
                    {...props}
                    close={() => nav(admin ? "Road Hazards" : "Activity")}
                  />
                )}
                {[
                  "Home",
                  "Road Hazards",
                  "Citizen Reports",
                  "Maintenance",
                  "Activity",
                ].includes(page) &&
                  !creating && (
                    <>
                      <Field
                        label="Find by road, category, ID or status"
                        v={q}
                        set={Q}
                      />
                      {current && (
                        <Detail
                          key={current.id}
                          {...props}
                          x={current}
                          close={() => S(null)}
                        />
                      )}
                      {!list.length && (
                        <Card>
                          <T muted>No matching records</T>
                        </Card>
                      )}
                      {!current &&
                        list.map((x) => (
                          <Pressable key={x.id} onPress={() => S(x.id)}>
                            <Card>
                              <Row>
                                <Ionicons
                                  name="warning"
                                  size={21}
                                  color={x.severity > 2 ? "#d45232" : "#bc8312"}
                                />
                                <View style={{ flex: 1 }}>
                                  <T bold>
                                    {x.category} · #{x.id}
                                  </T>
                                  <T muted>
                                    {x.road} · Severity {x.severity}
                                  </T>
                                </View>
                                <T bold>{x.status} ›</T>
                              </Row>
                            </Card>
                          </Pressable>
                        ))}
                    </>
                  )}
              </>
            )}
          </View>
        </ScrollView>
        {!admin && !riding && (
          <View style={{ flexDirection: "row", padding: 7 }}>{menu}</View>
        )}
      </SafeAreaView>
    </Theme.Provider>
  );
}
function Editor({ x, admin, s, data, close, run, M, reload }: any) {
  const [v, V] = useState<any>(
      x || {
        ...(s.demo
          ? { ...point, lat: admin ? 10.99 : 10.988 }
          : { lat: "", lon: "" }),
        category: admin ? "Speed breaker" : "Pothole",
        road: s.demo ? "NH 83 • simulation" : "",
        severity: 3,
      },
    ),
    [file, F] = useState<any>();
  const set = (k: string) => (value: any) => V({ ...v, [k]: value });
  async function submit() {
    if (String(v.lat).trim() === "" || String(v.lon).trim() === "")
      throw Error("Select coordinates");
    const details = {
      category: v.category,
      road: v.road,
      description: v.description || "",
      lat: +v.lat,
      lon: +v.lon,
      severity: +v.severity,
      direction:
        v.direction == null || v.direction === "" ? null : +v.direction,
      expires: v.expires || null,
    };
    if (x)
      await api("/hazards/" + x.id, { status: x.status, details }, "PATCH");
    else {
      const res = await api("/hazards", details);
      if (file)
        try {
          await upload("/evidence/" + res.id, file);
        } catch (e: any) {
          close();
          await reload();
          throw Error("Report saved without photo. " + e.message);
        }
      close();
      M(
        "Saved #" +
          res.id +
          (res.duplicates.length
            ? " • Nearby matches " + res.duplicates.join(", ")
            : ""),
      );
      await reload();
      return;
    }
    close();
    await reload();
  }
  return (
    <Card>
      <T size={20} bold>
        {x
          ? "Edit hazard"
          : admin
            ? "Register hazard"
            : "Report only when safely stationary"}
      </T>
      <MapPanel
        pins={data.hazards}
        at={{ lat: +v.lat || 0, lon: +v.lon || 0 }}
        onPick={(p) => V({ ...v, ...p })}
      />
      <T bold>Hazard category • {v.category}</T>
      <Choices items={data.categories} v={v.category} set={set("category")} />
      {Object.entries({
        road: "Road name",
        description:
          v.category === "Speed restriction"
            ? "Official limit in km/h (number only)"
            : "Description",
        lat: "Latitude",
        lon: "Longitude",
        direction: "Travel heading ° (optional)",
        expires: "Expiry UTC (YYYY-MM-DDTHH:mm, optional)",
      }).map(([k, l]) => (
        <Field key={k} label={l} v={v[k]} set={set(k)} />
      ))}
      <T>Severity</T>
      <Choices
        items={["1", "2", "3", "4"]}
        v={String(v.severity)}
        set={set("severity")}
      />
      {!admin && (
        <Row>
          <B soft on={() => run(async () => F(await pick()))}>
            {file ? "Photo attached" : "Add photo"}
          </B>
          <B soft on={() => run(async () => F(await pick(true)))}>
            Camera
          </B>
        </Row>
      )}
      <B on={() => run(submit)}>Save hazard</B>
    </Card>
  );
}
function Detail(props: any) {
  const { x, close, admin, data, run, reload } = props;
  const [reason, R] = useState(""),
    [merged, G] = useState(""),
    [photo, P] = useState(""),
    [edit, E] = useState(false);
  const options: any = {
    Reported: ["Under Verification", "Rejected", "Duplicate"],
    "Under Verification": ["Verified", "Rejected", "Duplicate"],
    Verified: ["Repair Scheduled", "Resolved", "Inactive"],
    "Repair Scheduled": ["Resolved", "Inactive"],
  };
  const update = (status: string, dept?: number) =>
    run(async () => {
      await api(
        "/hazards/" + x.id,
        {
          status,
          dept,
          reason,
          merged: status === "Duplicate" ? +merged : null,
        },
        "PATCH",
      );
      await reload();
      close();
    });
  return (
    <Card>
      <Row>
        <T bold size={20}>
          #{x.id} {x.category}
        </T>
        <B soft on={close}>
          Close
        </B>
      </Row>
      <T>
        {x.description} · {x.lat}, {x.lon} · {x.source} ·{" "}
        {Math.round(x.confidence * 100)}% confidence
      </T>
      {x.history.map((h: any, i: number) => (
        <T key={i}>
          {h.status} {h.reason} · {h.created} UTC
        </T>
      ))}
      {admin ? (
        <>
          {x.photo && (
            <B
              soft
              on={() => run(async () => P(await api("/evidence/" + x.id)))}
            >
              Inspect evidence
            </B>
          )}
          {!!photo && (
            <Image
              style={{ height: 240 }}
              resizeMode="contain"
              source={{ uri: "data:image/jpeg;base64," + photo }}
            />
          )}
          <B soft on={() => E(!edit)}>
            Edit record
          </B>
          {edit && <Editor {...props} />}
          <Field label="Response / reason" v={reason} set={R} />
          <Field label="Original ID for duplicate" v={merged} set={G} />
          <Row>
            {options[x.status]?.map((k: string) => (
              <B key={k} on={() => update(k)}>
                {k}
              </B>
            ))}
          </Row>
          <T bold>Assign responsibility</T>
          <Row>
            {data.departments.map((d: any) => (
              <B key={d.id} soft on={() => update(x.status, d.id)}>
                {d.name}
              </B>
            ))}
          </Row>
        </>
      ) : (
        !x.mine &&
        !x.active && (
          <B
            on={() =>
              run(async () => {
                await api("/confirm/" + x.id, {});
                await reload();
              })
            }
          >
            Confirm hazard
          </B>
        )
      )}
    </Card>
  );
}
