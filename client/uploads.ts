import { Platform } from "react-native";
import * as Picker from "expo-image-picker";
import { api } from "./api";
export async function upload(url: string, file: any) {
  const form = new FormData();
  if (Platform.OS === "web")
    form.append(
      "file",
      file.file || (await (await fetch(file.uri)).blob()),
      file.name || "photo.jpg",
    );
  else
    form.append("file", {
      uri: file.uri,
      name: file.name || "photo.jpg",
      type: file.mimeType || "image/jpeg",
    } as any);
  return api(url, form);
}
export async function pick(camera = false) {
  if (camera && !(await Picker.requestCameraPermissionsAsync()).granted)
    throw Error("Camera permission required");
  const result = await (
    camera ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync
  )({ quality: 0.72 });
  return result.assets?.[0];
}
