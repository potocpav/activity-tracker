import React, { Fragment, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import useStore from "../Model/Store";
import { State, dayToISO } from "../Model/StoreTypes";
import * as D from "../Model/Date";
import { settingKeys } from "../Model/Restore";
import { exportFile, exportFileName, exportRows, ExportRow } from "../Model/BackupFormat";
import { version } from "../Model/Migrations";
import { appVersion, shareJson } from "../Model/DataFiles";
import { useAppTheme, useThemePalette, withAlpha } from "../Model/Theme";
import { SystemBars } from "../Components/SystemBars";
import Inset from "../Components/SafeAreaInset";
import { authenticate, deauthenticate, useAuthenticated } from "../Model/useAuthenticated";
import { Button } from "../Components/Element";
import { Checkbox, getStyles, plural, tabBadges } from "./RestoreBackup";
import TabStrip from "../Components/TabStrip";

/**
 * Exports chosen activities, for sharing or for an AI chat to read or edit. Nothing is
 * chosen at first: this is not a backup, and a file should hold only what is meant to go.
 */
const ExportData = ({ navigation }: { navigation: any }) => {
  const theme = useAppTheme();
  const palette = useThemePalette();
  const styles = getStyles(theme);
  const state: State = useStore((s: any) => s);
  const authenticated = useAuthenticated();
  const isAnyLocked = Object.values(state.activities).some((activity) => activity.locked);
  // Locked activities are listed unless hidden; the header's lock shows them
  const lockedHidden = state.hideLockedActivities && !authenticated;

  React.useEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        isAnyLocked && state.hideLockedActivities ? (
          <Button onPress={() => (authenticated ? deauthenticate() : authenticate())}>
            <MaterialCommunityIcons
              name={authenticated ? "lock-open-variant" : "lock"}
              size={24}
              color={theme.onSurface}
            />
          </Button>
        ) : null,
    });
  }, [navigation, isAnyLocked, state.hideLockedActivities, authenticated, theme]);

  const rows = useMemo(
    () => exportRows(state.tabs, state.activities, !lockedHidden),
    [state.tabs, state.activities, lockedHidden],
  );
  const [settings, setSettings] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const chosen = rows.filter((row) => selected.has(row.uuid));
  const canExport = settings || chosen.length > 0;

  const toggle = (uuid: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });

  const groups: { tabUuid: string; tabName: string; rows: ExportRow[] }[] = [];
  for (const row of rows) {
    const group = groups.find((g) => g.tabUuid === row.tabUuid);
    if (group) group.rows.push(row);
    else groups.push({ tabUuid: row.tabUuid, tabName: row.tabName, rows: [row] });
  }
  // One tab's activities show at a time, starting with the tab the app is on
  const [tabUuid, setTabUuid] = useState(state.currentTabUuid);
  const shown = groups.find((g) => g.tabUuid === tabUuid) ?? groups[0];
  const shownUuids = shown?.rows.map((row) => row.uuid) ?? [];
  const setAll = (uuids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const uuid of uuids) {
        if (on) next.add(uuid);
        else next.delete(uuid);
      }
      return next;
    });

  const doExport = async () => {
    if (chosen.some((row) => row.locked) && !authenticated && !(await authenticate())) {
      return;
    }
    const activities = chosen.map((row) => state.activities[row.uuid]);
    const settingValues = settings ? Object.fromEntries(settingKeys.map((key) => [key, state[key]])) : null;
    const data = exportFile(state.tabs, activities, settingValues, version, appVersion);
    await shareJson(exportFileName("export", dayToISO(D.today())), data, "Export Data");
  };

  return (
    <SafeAreaView style={styles.container} edges={["left", "right"]}>
      <SystemBars style={theme.variant == "light" ? "dark" : "light"} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.file}>
          <Text style={styles.description}>
            Choose what goes into the file. It describes its own format, so an AI chat can read or edit it; bring it
            back with Import from File or Import from Clipboard.
          </Text>
        </View>

        <View style={styles.card}>
          <Pressable
            onPress={() => setSettings(!settings)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: settings }}
            android_ripple={{ foreground: true, color: theme.elevation3 }}
            style={styles.row}
          >
            <Checkbox checked={settings} color={settings ? theme.primary : theme.onSurfaceVariant} />
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Settings</Text>
              <Text style={styles.description}>Theme, week start, locked activity options and hints.</Text>
            </View>
          </Pressable>
        </View>

        <View style={styles.card}>
          <View style={styles.activitiesHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Activities</Text>
              <Text style={styles.description}>
                {chosen.length} of {rows.length} selected
              </Text>
              {lockedHidden && isAnyLocked && (
                <Text style={styles.description}>Locked activities show once unlocked with the lock above.</Text>
              )}
            </View>
            {rows.length > 0 && (
              <Fragment>
                <Pressable style={styles.chip} onPress={() => setAll(shownUuids, true)}>
                  <Text style={styles.chipText}>All</Text>
                </Pressable>
                <Pressable style={styles.chip} onPress={() => setAll(shownUuids, false)}>
                  <Text style={styles.chipText}>None</Text>
                </Pressable>
              </Fragment>
            )}
          </View>
          {groups.length > 1 && (
            <TabStrip
              tabs={groups.map((g) => ({ uuid: g.tabUuid, name: g.tabName }))}
              currentTabUuid={shown.tabUuid}
              onSelect={setTabUuid}
              badges={tabBadges(groups, selected)}
            />
          )}
          {shown !== undefined && (
            <View key={shown.tabUuid}>
              {shown.rows.map((row) => {
                const checked = selected.has(row.uuid);
                return (
                  <Pressable
                    key={row.uuid}
                    onPress={() => toggle(row.uuid)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    android_ripple={{ foreground: true, color: theme.elevation3 }}
                    style={[styles.row, styles.activityRow]}
                  >
                    <Checkbox checked={checked} color={checked ? theme.primary : theme.onSurfaceVariant} />
                    <View style={[styles.dot, { backgroundColor: palette[row.color] }]} />
                    <Text numberOfLines={1} style={[styles.title, { flex: 1 }]}>
                      {row.name}
                    </Text>
                    {row.locked && (
                      <MaterialCommunityIcons name="lock-outline" size={18} color={theme.onSurfaceVariant} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.footerRow}>
          <Text style={[styles.description, styles.summary]}>
            {chosen.length === 0 && !settings
              ? "Nothing chosen yet."
              : `Export ${plural(chosen.length, "activity", "activities")}${settings ? " and settings" : ""}.`}
          </Text>
          <Pressable
            disabled={!canExport}
            onPress={() => doExport().catch((error) => Alert.alert("Can't export", (error as Error).message))}
            android_ripple={{ foreground: true, color: theme.elevation3 }}
            style={[
              styles.restoreButton,
              { backgroundColor: canExport ? theme.primary : withAlpha(theme.onSurface, 0.12) },
            ]}
          >
            <Text style={[styles.restoreText, { color: canExport ? theme.onPrimary : theme.onSurfaceDisabled }]}>
              Export
            </Text>
          </Pressable>
        </View>
        <Inset type="bottom" />
      </View>
    </SafeAreaView>
  );
};

export default ExportData;
