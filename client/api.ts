import { Platform } from "react-native";
import * as Secure from "expo-secure-store";
export const base = process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000";
export type Session = {
  access: string;
  refresh: string;
  role: string;
  demo: boolean;
};
let session: Session | null = null;
let rotating: Promise<void> | undefined;
export async function save(s: Session | null) {
  session = s;
  if (Platform.OS === "web") {
    if (s) sessionStorage.setItem("rn", JSON.stringify(s));
    else sessionStorage.removeItem("rn");
  } else if (s) await Secure.setItemAsync("rn", JSON.stringify(s));
  else await Secure.deleteItemAsync("rn");
}
export async function restore() {
  const raw =
    Platform.OS === "web"
      ? sessionStorage.getItem("rn")
      : await Secure.getItemAsync("rn");
  session = raw ? JSON.parse(raw) : null;
  return session;
}
export async function api(
  path: string,
  data?: any,
  method = data ? "POST" : "GET",
  retry = true,
): Promise<any> {
  const sent = session,
    form = data instanceof FormData;
  const ctrl = new AbortController(),
    timer = setTimeout(() => ctrl.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(base + path, {
      method,
      signal: ctrl.signal,
      headers: {
        ...(form ? {} : { "Content-Type": "application/json" }),
        ...(sent ? { Authorization: "Bearer " + sent.access } : {}),
      },
      body: form ? data : JSON.stringify(data),
    });
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && sent && retry && path != "/login") {
    if (sent === session)
      await (rotating ??= api(
        "/refresh",
        { refresh: sent.refresh },
        "POST",
        false,
      )
        .then((s) => (sent === session ? save(s) : undefined))
        .finally(() => (rotating = undefined)));
    return api(path, data, method, false);
  }
  const body = await res.json();
  if (!res.ok)
    throw Error(
      Array.isArray(body.detail)
        ? body.detail.map((x: any) => x.loc.at(-1) + " " + x.msg).join(", ")
        : body.detail || "Request failed",
    );
  return body;
}
