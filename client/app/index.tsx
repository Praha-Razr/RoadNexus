import { cache } from "../cache";
import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api, restore, save, Session } from "../api";
export default function App() {
  const [s, set] = useState<Session | null>(null),
    [email, E] = useState(""),
    [password, P] = useState(""),
    [error, F] = useState(""),
    [register, R] = useState(false);
  useEffect(() => {
    restore()
      .then(set)
      .catch((e) => F(e.message));
  }, []);
  async function login() {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      F("Enter a valid email address.");
      return;
    }
    try {
      const data = await api(register ? "/register" : "/login", {
        email,
        password,
      });
      await save(data);
      set(data);
      P("");
      F("");
    } catch (e: any) {
      F(e.message);
    }
  }
  async function logout() {
    try {
      await api("/logout", {});
    } catch {
      F("Signed out locally. Server session could not be revoked.");
    }
    await cache(null).catch(() => {});
    await save(null);
    E("");
    P("");
    set(null);
  }
  if (s) return <Portal s={s} logout={logout} />;
  return (
    <ScrollView
      contentContainerStyle={{
        backgroundColor: "#092c32",
        flexGrow: 1,
        justifyContent: "center",
        alignItems: "center",
        padding: 22,
        gap: 22,
      }}
    >
      <Ionicons name="navigate-circle" size={68} color="#b8ed70" />
      <Text
        style={{
          color: "white",
          fontSize: 40,
          fontWeight: "900",
          letterSpacing: -2,
        }}
      >
        RoadNexus
      </Text>
      <Text style={{ color: "#c5dfdc" }}>
        Predict Risks. Connect Communities. Protect Lives.
      </Text>
      <View
        style={{
          backgroundColor: "white",
          width: "100%",
          maxWidth: 418,
          borderRadius: 22,
          padding: 26,
          gap: 16,
        }}
      >
        <Text style={{ fontSize: 22, fontWeight: "700" }}>
          {register ? "Citizen registration" : "Sign in"}
        </Text>
        {["Email", "Password (10+ characters)"].map((p, i) => (
          <TextInput
            key={p}
            placeholder={p}
            placeholderTextColor="#53696a"
            accessibilityLabel={p}
            style={{
              padding: 14,
              backgroundColor: "#edf4f2",
              borderRadius: 10,
            }}
            autoCapitalize="none"
            secureTextEntry={!!i}
            value={i ? password : email}
            onChangeText={i ? P : E}
          />
        ))}
        {!!error && <Text style={{ color: "#ac3020" }}>{error}</Text>}
        <Pressable
          onPress={login}
          style={{ padding: 16, backgroundColor: "#006858", borderRadius: 12 }}
        >
          <Text
            style={{ color: "white", textAlign: "center", fontWeight: "bold" }}
          >
            {register ? "Create account" : "Continue"}
          </Text>
        </Pressable>
        <Pressable onPress={() => R(!register)}>
          <Text style={{ textAlign: "center", padding: 10 }}>
            {register ? "Back to login" : "Register as a citizen"}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
import Portal from "../Portal";
