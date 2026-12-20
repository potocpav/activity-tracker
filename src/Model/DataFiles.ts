import { Alert } from "react-native";
import { File, Paths, EncodingType } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import * as Clipboard from "expo-clipboard";
import appJson from "../../app.json";
import { version, migrate } from "./Migrations";
import { readBackup } from "./Restore";
import { extractJson } from "./BackupFormat";
import { newUuid } from "./Uuid";

/** Writing exported files, and reading files and text back into the Restore Backup screen */

/** The app's version, as the release tags name it */
export const appVersion: string = appJson.expo.version;

/** Writes the text to a temporary file and opens the share sheet for it */
export const shareFile = async (fileName: string, text: string, mimeType: string, dialogTitle: string) => {
  const file = new File(Paths.cache, fileName);
  try {
    if (file.exists) file.delete();
    file.create();
    file.write(text, { encoding: EncodingType.UTF8 });
    await Sharing.shareAsync(file.uri, { dialogTitle, mimeType });
  } catch (error) {
    console.error(error);
  }
  if (file.exists) file.delete();
};

export const shareJson = (fileName: string, data: object, dialogTitle: string) =>
  shareFile(fileName, JSON.stringify(data, null, 2), "application/json", dialogTitle);

/** Opens the Restore Backup screen for the file's JSON, or says it is not a backup */
export const openBackup = (navigation: any, json: unknown, fileName: string) => {
  if (typeof json !== "object" || json === null || typeof (json as any).version !== "number") {
    Alert.alert("Not an Activities backup", "This doesn't look like data exported from Activities.");
    return;
  }
  const { backup, problems, warnings } = readBackup(json, version, migrate, newUuid);
  navigation.navigate("RestoreBackup", { fileName, backup, problems, warnings });
};

/** Opens text that may hold a backup: a file's contents, or text pasted or shared from a chat */
export const openBackupText = (navigation: any, text: string, source: string) =>
  openBackup(navigation, extractJson(text), source);

/** Reads a file at a content:// or file:// uri */
export const openBackupUri = async (navigation: any, uri: string, fileName: string) => {
  try {
    openBackupText(navigation, await new File(uri).text(), fileName);
  } catch (error) {
    console.error(error);
    Alert.alert("Can't read the file", (error as Error).message);
  }
};

/** Lets the user pick a file, then opens it */
export const importFromFile = async (navigation: any) => {
  const result = await DocumentPicker.getDocumentAsync({
    // Files shared from chats and cloud drives are often not typed as JSON
    type: ["application/json", "application/octet-stream", "text/plain"],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return;
  const asset = result.assets[0];
  await openBackupUri(navigation, asset.uri, asset.name);
};

export const importFromClipboard = async (navigation: any) => {
  const text = await Clipboard.getStringAsync();
  if (text.trim() === "") {
    Alert.alert("The clipboard is empty", "Copy the data first, for example the whole answer of an AI chat.");
    return;
  }
  openBackupText(navigation, text, "Clipboard");
};

/**
 * Opens what another app handed over: a file opened with Activities, or a file or text
 * shared to it (see WithIncomingData.js). Other links, such as the dev client's, are left alone.
 */
export const openIncomingUrl = (navigation: any, url: string | null | undefined) => {
  if (!url || !/^(content|file):/.test(url)) return;
  // Content uris often end in an id rather than a name
  const last = decodeURIComponent(url).split("/").pop() ?? "";
  const name = url.endsWith("/shared-text.txt") ? "Shared text" : /\.\w+$/.test(last) ? last : "Shared file";
  openBackupUri(navigation, url, name);
};
