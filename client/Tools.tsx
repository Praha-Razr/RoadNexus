import React, { useState } from "react";
import { Linking, Platform } from "react-native";
import * as Location from "expo-location";
import * as Files from "expo-document-picker";
import { T, B, Card, Row, Field, Choices } from "./ui";
import { upload, pick } from "./uploads";
import { MapPanel } from "./Map";
import { api } from "./api";
const utc = (hours = 0) =>
  new Date(Date.now() + hours * 3600000).toISOString().slice(0, 16);
export function OfficialTools({ page, data, run, M, reload }: any) {
  const sign = page === "Sign Registry";
  const [v, V] = useState<any>({
      lat: 10.99,
      lon: 76.96,
      inspection: utc().slice(0, 10),
      starts: utc(),
      expires: utc(4),
      severity: 3,
      radius: 500,
      category: "Flooding",
    }),
    [file, F] = useState<any>(),
    [suggestion, S] = useState(""),
    [batch, H] = useState<any>(),
    [checked, K] = useState(false);
  const point = { lat: +v.lat, lon: +v.lon };
  const active = data.hazards.filter((x: any) => x.active);
  const selected = active.find((x: any) => x.id === v.hid);
  const fields = sign
    ? { remarks: "Official remarks", inspection: "Inspection date YYYY-MM-DD" }
    : {
        message: "Alert message",
        severity: "Severity 1–4",
        radius: "Radius in metres",
        starts: "Start UTC",
        expires: "Expiry UTC",
      };
  async function photo(camera: boolean) {
    const f = await pick(camera);
    if (!f) return;
    F(f);
    K(false);
    S("Manual classification available");
    const x = await upload("/classify", f);
    S(
      x.manual
        ? "Model unavailable. Choose manually."
        : "Suggestion • " +
            x.category +
            " " +
            Math.round(x.confidence * 100) +
            "%",
    );
  }
  async function submit() {
    if (sign) {
      if (!checked || !selected)
        throw Error("Check the linked category and confirm it");
      const id = await api("/signs", {
        ...point,
        hid: v.hid,
        remarks: v.remarks || "",
        inspection: v.inspection,
      });
      if (file) await upload("/signs/" + id + "/photo", file);
    } else
      await api("/broadcasts", {
        ...point,
        message: v.message,
        severity: +v.severity,
        radius: +v.radius,
        category: v.category,
        starts: v.starts,
        expires: v.expires,
      });
    await reload();
    M("Published");
    K(false);
  }
  return (
    <>
      <Card>
        <T bold>
          {sign
            ? "Tap the physical sign position"
            : "Tap the centre of the affected area"}
        </T>
        <MapPanel pins={active} at={point} onPick={(p) => V({ ...v, ...p })} />
        {sign ? (
          <>
            <Row>
              <B soft on={() => run(() => photo(false))}>
                Upload sign
              </B>
              <B soft on={() => run(() => photo(true))}>
                Camera
              </B>
            </Row>
            <T>{suggestion}</T>
            <T bold>Link verified hazard and sign category</T>
            <Row>
              {active.map((x: any) => (
                <B
                  key={x.id}
                  soft={x.id !== v.hid}
                  on={() => {
                    K(false);
                    V({ ...v, hid: x.id });
                  }}
                >
                  #{x.id} {x.category} • {x.road}
                </B>
              ))}
            </Row>
            {selected && (
              <B soft={!checked} on={() => K(!checked)}>
                {checked ? "✓ Verified" : "Confirm category"} •{" "}
                {selected.category} ({selected.lat}, {selected.lon})
              </B>
            )}
          </>
        ) : (
          <Choices
            items={[
              "Flooding",
              "Closure",
              "Landslide",
              "Construction",
              "Bridge damage",
              "Traffic disruption",
            ]}
            v={v.category}
            set={(category: string) => V({ ...v, category })}
          />
        )}
        {Object.entries({ lat: "Latitude", lon: "Longitude", ...fields }).map(
          ([k, l]) => (
            <Field
              key={k}
              label={l}
              v={v[k]}
              set={(value: string) => V({ ...v, [k]: value })}
            />
          ),
        )}
        <B on={() => run(submit)}>Publish {sign ? "sign" : "broadcast"}</B>
      </Card>
      {sign ? (
        <>
          <Card>
            <T bold>Bulk registration</T>
            <T>CSV or XLSX • hid,lat,lon,remarks,inspection</T>
            <B
              on={() =>
                run(async () => {
                  H(null);
                  const f = (await Files.getDocumentAsync()).assets?.[0];
                  if (f) H({ f, ...(await upload("/signs/import", f)) });
                })
              }
            >
              Preview import
            </B>
            {batch && (
              <>
                <T>{batch.errors.join("\n")}</T>
                {batch.preview.map((x: any, i: number) => (
                  <T key={i}>
                    #{x.hid} · {x.lat}, {x.lon} · {x.inspection} {x.remarks}
                  </T>
                ))}
                {!batch.errors.length && batch.preview.length > 0 && (
                  <B
                    on={() =>
                      run(async () => {
                        const result = await upload(
                          "/signs/import?publish_rows=true",
                          batch.f,
                        );
                        M(
                          result.errors.join(", ") ||
                            result.published + " published",
                        );
                        H(null);
                        await reload();
                      })
                    }
                  >
                    Confirm and import
                  </B>
                )}
              </>
            )}
          </Card>
          {data.signs?.map((x: any) => (
            <Card key={x.id}>
              <T bold>
                {x.category} · {x.road} · #{x.hid}
              </T>
              <T>
                Sign {x.lat}, {x.lon} → Hazard {x.hazard_lat}, {x.hazard_lon} •{" "}
                {x.direction ?? "All directions"} • {x.inspection} {x.remarks}
              </T>
            </Card>
          ))}
        </>
      ) : (
        data.alerts.map((x: any) => (
          <Card key={x.id}>
            <T>
              {x.message} • {x.radius} m • until {x.expires} UTC
            </T>
          </Card>
        ))
      )}
    </>
  );
}
export function Personal({ page, data, run, M, reload }: any) {
  const [name, N] = useState(""),
    [phone, P] = useState(""),
    [selected, S] = useState<any>(),
    [message, V] = useState("");
  const trips = data.rides || [],
    real = trips.filter((t: any) => !t.simulation);
  async function preview() {
    if (!selected) throw Error("Select an emergency contact");
    if (!(await Location.requestForegroundPermissionsAsync()).granted)
      throw Error("Location permission required");
    const { coords: p } = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    V(
      "I need help. My location (±" +
        Math.round(p.accuracy || 0) +
        " m) https://maps.google.com/?q=" +
        p.latitude +
        "," +
        p.longitude,
    );
  }
  if (page === "Profile" || page === "Home")
    return (
      <Card>
        <T size={19} bold>
          Emergency SOS
        </T>
        <T>Choose a contact. Review your GPS location before sharing.</T>
        {data.contacts?.map((x: any) => (
          <Row key={x.id}>
            <B
              soft={x.id !== selected?.id}
              on={() => {
                S(x);
                V("");
              }}
            >
              {x.name} {x.phone}
            </B>
            {page === "Profile" && (
              <B
                soft
                on={() =>
                  run(async () => {
                    await api("/contacts/" + x.id, undefined, "DELETE");
                    S(null);
                    V("");
                    await reload();
                  })
                }
              >
                Remove
              </B>
            )}
          </Row>
        ))}
        {page === "Profile" ? (
          <>
            <Field label="Contact name" v={name} set={N} />
            <Field label="Phone with country code" v={phone} set={P} />
            <B
              on={() =>
                run(async () => {
                  await api("/contacts", { name, phone });
                  N("");
                  P("");
                  await reload();
                })
              }
            >
              Add contact
            </B>
          </>
        ) : (
          <T muted>Manage contacts in Profile</T>
        )}
        <B red on={() => run(preview)}>
          Preview SOS with GPS
        </B>
        {!!message && (
          <>
            <T>{message}</T>
            <B
              red
              on={() =>
                run(async () => {
                  await Linking.openURL(
                    "sms:" +
                      selected.phone +
                      (Platform.OS === "ios" ? "&" : "?") +
                      "body=" +
                      encodeURIComponent(message),
                  );
                  M("Check your SMS app. Delivery unconfirmed.");
                })
              }
            >
              Open SMS for {selected.name}
            </B>
            <T>Send in your SMS app. Delivery unconfirmed.</T>
          </>
        )}
      </Card>
    );
  return (
    <Card>
      <T bold>
        {page === "Recent" ? "Recent ride" : "Ride history"} •{" "}
        {real.reduce((n: number, t: any) => n + t.km, 0).toFixed(1)} GPS km
        total
      </T>
      {!trips.length && <T>No saved rides</T>}
      {trips.slice(0, page === "Recent" ? 1 : undefined).map((t: any) => (
        <T key={t.id}>
          {t.simulation ? "SIMULATION" : "GPS"} · {t.created} UTC ·{" "}
          {t.km.toFixed(2)} km · {t.seconds}s · {t.warnings.length} warnings ·{" "}
          {t.violations} known-limit exceedances ·{" "}
          {t.km > 0
            ? "prototype score " + Math.max(0, 100 - t.violations * 5) + "/100"
            : "No route distance recorded"}
        </T>
      ))}
    </Card>
  );
}
