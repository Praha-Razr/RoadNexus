import { Platform } from "react-native";
import { readCache } from "./ranking";
const key = "rn-route";
let connection: Promise<import("expo-sqlite").SQLiteDatabase> | undefined;
function db() {
  return (connection ??= openCache().catch((error) => {
    connection = undefined;
    throw error;
  }));
}
async function openCache() {
  const sql: typeof import("expo-sqlite") = require("expo-sqlite");
  const c = sql.openDatabaseSync("rides.db", { useNewConnection: true });
  c.execSync(
    "CREATE TABLE IF NOT EXISTS cache(id INTEGER PRIMARY KEY, body TEXT)",
  );
  return c;
}
export async function cache(value: any) {
  if (Platform.OS === "web") {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } else
    await (
      await db()
    ).runAsync(
      "INSERT OR REPLACE INTO cache VALUES (1,?)",
      JSON.stringify(value),
    );
}
export async function cached() {
  return readCache(
    Platform.OS === "web"
      ? localStorage.getItem(key)
      : (
          await (
            await db()
          ).getFirstAsync<{ body: string }>("SELECT body FROM cache WHERE id=1")
        )?.body || null,
  );
}
