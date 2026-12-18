import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const pw = readFileSync("../.env", "utf8").match(/DEMO_PASSWORD=(\S+)/)[1];
const browser = await chromium.launch({ channel: "chrome", headless: true });
async function open(name, width, height) {
  const p = await browser.newPage({ viewport: { width, height } });
  p.on("pageerror", (e) => console.log("error", e.message.slice(0, 150)));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 120));
  });
  await p.goto("http://localhost:8081", { timeout: 100000 });
  await p
    .getByPlaceholder("Email")
    .fill(name + "@road.test", { timeout: 90000 });
  await p.getByPlaceholder(/Password/).fill(pw);
  await p.getByText("Continue", { exact: true }).click();
  await p.getByText("Sync", { exact: true }).waitFor();
  await p.waitForTimeout(2500);
  for (const w of [width, 768, 1920, width]) {
    await p.setViewportSize({ width: w, height: w === 1920 ? 1080 : height });
    await p.waitForTimeout(150);
    if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw Error("Overflow " + w);
  }
  console.log((await p.locator("body").innerText()).slice(0, 400));
  await p.screenshot({ path: "../" + name + ".png" });
  return p;
}
try {
  const a = await open("officer", 1366, 768),
    r = await open("rider", 390, 844);
  if (process.env.RUN_WORKFLOW === "1") {
    const click = (p, label) =>
      p.getByText(label, { exact: true }).first().click({ timeout: 8000 });
    const save = async (p) => {
      const done = p.waitForResponse(
        (res) =>
          res.url().endsWith("/hazards") && res.request().method() === "POST",
      );
      await click(p, "Save hazard");
      const res = await done;
      if (!res.ok()) throw Error(await res.text());
      return (await res.json()).id;
    };
    let id = Number(process.env.RESUME_ID);
    if (!id) {
      await click(a, "Add hazard");
      const speed = await save(a);
      await click(r, "Report");
      const chooser = r.waitForEvent("filechooser");
      await click(r, "Add photo");
      await (await chooser).setFiles("../rider.png");
      await r.getByText("Photo attached").waitFor({ timeout: 8000 });
      id = await save(r);
      console.log("created", speed, id);
      await r.getByText("Activity", { exact: true }).first().waitFor();
    }
    await click(a, "Citizen Reports");
    async function selectIssue() {
      await click(a, "Sync");
      await click(a, "Pothole · #" + id);
    }
    await selectIssue();
    await a.waitForTimeout(900);
    await a.screenshot({ path: "../detail.png" });
    await click(a, "Inspect evidence");
    await a
      .locator('img[src^="data:image/jpeg"]')
      .first()
      .waitFor({ state: "attached", timeout: 6000 });
    const transition = async (label) => {
      let done = a.waitForResponse((res) => res.request().method() === "PATCH");
      await click(a, label);
      if (!(await done).ok()) throw Error(label);
      await a.getByText("Close", { exact: true }).waitFor({ state: "hidden" });
    };
    await transition("Under Verification");
    await selectIssue();
    await transition("Verified");
    await click(r, "Navigate");
    await click(r, "Load demo routes");
    await click(r, "Start simulation");
    await r
      .getByText(/m • Speed breaker/)
      .first()
      .waitFor({ timeout: 15000 });
    await click(r, "Pause");
    await click(r, "Resume");
    await r
      .getByText(/m • Pothole/)
      .first()
      .waitFor({ timeout: 32000 });
    console.log("both warnings displayed");
    await click(r, "Pause");
    await selectIssue();
    await transition("Resolved");
    await click(r, "Sync");
    await r
      .getByText(/m • Pothole/)
      .waitFor({ state: "hidden", timeout: 12000 });
    await click(r, "End ride");
    await click(r, "Activity");
    await click(r, "Pothole · #" + id);
    await r
      .getByText(/Resolved .*UTC/)
      .first()
      .waitFor({ timeout: 8000 });
    console.log("resolved in both sessions");
    await r.route("**/feed", (route) => route.abort());
    await r.reload();
    await r
      .getByText(/Offline • saved/)
      .first()
      .waitFor({ timeout: 15000 });
    await r
      .getByText("Start simulation", { exact: true })
      .waitFor({ timeout: 10000 });
    await r.unroute("**/feed");
    await click(r, "Sync");
    await r.getByText(/Offline • saved/).waitFor({ state: "hidden" });
    console.log("cached route restored, API recovered");
  }
} finally {
  await browser.close();
}
