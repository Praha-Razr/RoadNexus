import React, { createContext, useContext } from "react";
import { View, Text, Pressable, TextInput, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
export const light = {
  bg: "#eef3f2",
  ink: "#102f35",
  muted: "#526c70",
  card: "#ffffff",
  line: "#dbe6e4",
  accent: "#006652",
};
export const dark = {
  bg: "#091e23",
  ink: "#ecfffa",
  muted: "#afc6c6",
  card: "#163239",
  line: "#325258",
  accent: "#08755f",
};
export const Theme = createContext(light);
export const useTheme = () => useContext(Theme);
export function T({
  children,
  size = 15,
  bold = false,
  color,
  muted = false,
}: any) {
  let t = useTheme();
  return (
    <Text
      style={{
        fontSize: size,
        fontWeight: bold ? "700" : "400",
        color: color || (muted ? t.muted : t.ink),
        letterSpacing: size >= 24 ? -0.8 : 0,
      }}
    >
      {children}
    </Text>
  );
}
export function Row({ children }: any) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        flexWrap: "wrap",
      }}
    >
      {children}
    </View>
  );
}
export function Card({ children }: any) {
  let t = useTheme();
  return (
    <View
      style={{
        padding: 17,
        gap: 12,
        backgroundColor: t.card,
        borderWidth: 1,
        borderColor: t.line,
        borderRadius: 18,
      }}
    >
      {children}
    </View>
  );
}
export function B({ children, on, soft = false, red = false, icon }: any) {
  let t = useTheme(),
    color = soft ? t.ink : "white";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={on}
      style={({ pressed }) => ({
        opacity: pressed ? 0.7 : 1,
        paddingHorizontal: 14,
        minHeight: 46,
        borderRadius: 12,
        backgroundColor: red ? "#b33424" : soft ? t.bg : t.accent,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
      })}
    >
      {icon && <Ionicons name={icon} color={color} size={18} />}
      <T size={14} bold color={color}>
        {children}
      </T>
    </Pressable>
  );
}
export function Field({ label, v, set }: any) {
  let t = useTheme();
  return (
    <View style={{ gap: 6, flexGrow: 1, minWidth: 120 }}>
      <T muted size={13} bold>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        value={String(v ?? "")}
        onChangeText={set}
        style={{
          borderRadius: 10,
          padding: 12,
          minHeight: 46,
          color: t.ink,
          backgroundColor: t.bg,
          borderWidth: 1,
          borderColor: t.line,
        }}
      />
    </View>
  );
}
export function Choices({ items, v, set }: any) {
  return (
    <ScrollView
      horizontal
      contentContainerStyle={{ gap: 6 }}
      showsHorizontalScrollIndicator
    >
      {items.map((x: string) => (
        <B key={x} soft={x !== v} on={() => set(x)}>
          {x}
        </B>
      ))}
    </ScrollView>
  );
}
