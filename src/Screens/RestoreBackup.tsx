import React, { Fragment, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, ToastAndroid, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import useStore from "../Model/Store";
import { State } from "../Model/StoreTypes";
import { Backup, restorePlan, restoreRows, RestoreRow } from "../Model/Restore";
import { Theme, useAppTheme, useThemePalette, withAlpha } from "../Model/Theme";
import { SystemBars } from "../Components/SystemBars";
import Inset from "../Components/SafeAreaInset";
import { authenticate, useAuthenticated } from "../Model/useAuthenticated";
import { useHeaderLock } from "../Components/HeaderLock";
import TabStrip from "../Components/TabStrip";

export type RestoreBackupParams = {
  fileName: string;
  backup: Backup | null;
  problems: string[];
  // What reading the file fixed; listed, but restoring goes ahead
  warnings?: string[];
};

/** How many of each tab's activities are chosen, "2/5" */
export const tabBadges = (groups: { tabUuid: string; rows: { uuid: string }[] }[], selected: Set<string>) =>
  Object.fromEntries(
    groups.map((g) => [g.tabUuid, `${g.rows.filter((row) => selected.has(row.uuid)).length}/${g.rows.length}`]),
  );

/** What a locked activity is called while locked activities are hidden */
const LOCKED_NAME = "(locked)";

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const Checkbox = ({ checked, color }: { checked: boolean; color: string }) => (
  <MaterialCommunityIcons name={checked ? "checkbox-marked" : "checkbox-blank-outline"} size={24} color={color} />
);

/** Shows what a backup holds, and restores the chosen activities and settings from it. */
const RestoreBackup = ({ navigation, route }: { navigation: any; route: { params: RestoreBackupParams } }) => {
  const { fileName, backup, problems, warnings = [] } = route.params;
  const theme = useAppTheme();
  const palette = useThemePalette();
  const styles = getStyles(theme);
  const state: State = useStore((s: any) => s);
  const restoreBackup = useStore((s: any) => s.restoreBackup);

  const local = {
    tabs: state.tabs,
    activities: state.activities,
    currentTabUuid: state.currentTabUuid,
    deletedTabs: state.deletedTabs,
    deletedActivities: state.deletedActivities,
    deletedDataPoints: state.deletedDataPoints,
    deletedTags: state.deletedTags,
  };
  // Compared once, against the data as it was when the screen opened
  const rows = useMemo(() => (backup === null ? [] : restoreRows(local, backup.model)), [backup]);
  // While locked activities are hidden, they are listed and restored as usual, but under a
  // placeholder name until unlocked with the header's lock
  const authenticated = useAuthenticated();
  const isLocked = (uuid: string) => !!state.activities[uuid]?.locked || !!backup?.model.activities[uuid]?.locked;
  const hidden = state.hideLockedActivities && !authenticated;
  const nameOf = (row: { uuid: string; name: string }) => (hidden && isLocked(row.uuid) ? LOCKED_NAME : row.name);
  const anyLocked = rows.some((row) => isLocked(row.uuid)) || Object.values(state.activities).some((a) => a.locked);
  useHeaderLock(navigation, state.hideLockedActivities && anyLocked, theme);
  const choosable = rows.filter((row) => row.kind !== "same");
  const unchanged = rows.filter((row) => row.kind === "same");

  const [settings, setSettings] = useState(true);
  const [keepExtra, setKeepExtra] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(choosable.map((row) => row.uuid)));

  const options = { keepExtra, activityUuids: [...selected] };
  const plan = backup === null ? null : restorePlan(local, backup.model, options);
  const extraCount =
    backup === null
      ? 0
      : Object.keys(state.activities).filter(
          (uuid) => !(uuid in backup.model.activities) && !rows.some((row) => row.uuid === uuid),
        ).length;

  const describe = (removed: string[]) => {
    const parts: string[] = [];
    if (plan !== null) {
      if (plan.replace.length > 0) parts.push(`replace ${plan.replace.length}`);
      if (plan.add.length > 0) parts.push(`add ${plan.add.length}`);
      if (removed.length > 0) parts.push(`delete ${removed.length}`);
    }
    const count = plan === null ? 0 : plan.replace.length + plan.add.length + removed.length;
    return (
      (parts.length > 0
        ? parts.join(", ").replace(/^./, (c) => c.toUpperCase()) + (count === 1 ? " activity" : " activities")
        : "No activities change") + (settings ? ", and restore settings." : ".")
    );
  };
  const summary = describe(plan === null ? [] : plan.remove);
  const changeCount = plan === null ? 0 : plan.replace.length + plan.add.length + plan.remove.length;
  const canRestore = backup !== null && (changeCount > 0 || settings);

  const toggle = (uuid: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });

  const restore = () => {
    if (backup === null || plan === null) return;
    const isAnyLocked = Object.values(state.activities).some((activity) => activity.locked);
    const weakensLocks =
      settings &&
      isAnyLocked &&
      ((backup.settings.hideLockedActivities ?? state.hideLockedActivities) !== state.hideLockedActivities ||
        (backup.settings.forceBiometrics ?? state.forceBiometrics) !== state.forceBiometrics);
    const deleted = plan.remove.map((uuid) => nameOf(state.activities[uuid]));
    Alert.alert(
      "Restore backup",
      describe(plan.remove) +
        (deleted.length > 0
          ? `\n\nThese activities, with all their data, will be deleted:\n${deleted.join("\n")}`
          : "") +
        "\n\nThis cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore",
          style: "destructive",
          onPress: async () => {
            if ((plan.touchesLocked || weakensLocks) && !(await authenticate())) {
              return;
            }
            restoreBackup(backup, { ...options, settings });
            ToastAndroid.show("Backup restored", ToastAndroid.SHORT);
            navigation.popTo("Activities");
          },
        },
      ],
    );
  };

  // The choosable rows, grouped by the tab they end up in
  const groups: { tabUuid: string; tabName: string; rows: RestoreRow[] }[] = [];
  for (const row of choosable) {
    const group = groups.find((g) => g.tabUuid === row.tabUuid);
    if (group) group.rows.push(row);
    else groups.push({ tabUuid: row.tabUuid, tabName: row.tabName, rows: [row] });
  }
  // One tab's activities show at a time
  const [tabUuid, setTabUuid] = useState<string | null>(null);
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

  const pointCount =
    backup === null ? 0 : Object.values(backup.model.activities).reduce((n, a) => n + a.dataPoints.length, 0);

  const OptionRow = ({
    checked,
    onPress,
    title,
    description,
  }: {
    checked: boolean;
    onPress: () => void;
    title: string;
    description: string;
  }) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      android_ripple={{ foreground: true, color: theme.elevation3 }}
      style={styles.row}
    >
      <Checkbox checked={checked} color={checked ? theme.primary : theme.onSurfaceVariant} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.container} edges={["left", "right"]}>
      <SystemBars style={theme.variant == "light" ? "dark" : "light"} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.file}>
          <Text style={styles.title}>{fileName}</Text>
          {backup !== null && (
            <Text style={styles.description}>
              {plural(backup.model.tabs.length, "tab", "tabs")} ·{" "}
              {plural(Object.keys(backup.model.activities).length, "activity", "activities")} ·{" "}
              {plural(pointCount, "point", "points")}
            </Text>
          )}
        </View>

        {problems.length > 0 && (
          <View style={[styles.card, styles.problems]}>
            <MaterialCommunityIcons name="alert-circle-outline" size={24} color={theme.error} />
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={[styles.description, { color: theme.error }]}>Nothing can be restored from this file.</Text>
              {problems.map((problem, i) => (
                <Text key={i} style={[styles.description, { color: theme.error }]}>
                  {problem}
                </Text>
              ))}
            </View>
          </View>
        )}

        {backup !== null && warnings.length > 0 && (
          <View style={[styles.card, styles.problems]}>
            <MaterialCommunityIcons name="information-outline" size={24} color={theme.onSurfaceVariant} />
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={styles.description}>Some things in the file were fixed on the way in:</Text>
              {warnings.map((warning, i) => (
                <Text key={i} style={styles.description}>
                  • {warning}
                </Text>
              ))}
            </View>
          </View>
        )}

        {backup !== null && (
          <Fragment>
            <View style={styles.card}>
              <OptionRow
                checked={settings}
                onPress={() => setSettings(!settings)}
                title="Restore settings"
                description="Theme, week start, locked activity options and hints from the backup."
              />
              <OptionRow
                checked={keepExtra}
                onPress={() => setKeepExtra(!keepExtra)}
                title="Keep extra activities"
                description={
                  extraCount === 0
                    ? "Every activity on this device is in the backup."
                    : keepExtra
                      ? `The ${plural(extraCount, "activity", "activities")} on this device that the backup doesn't have will stay.`
                      : `The ${plural(extraCount, "activity", "activities")} on this device that the backup doesn't have will be deleted.`
                }
              />
            </View>

            <View style={styles.card}>
              <View style={styles.activitiesHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>Restore activities</Text>
                  <Text style={styles.description}>
                    {selected.size} of {choosable.length} selected
                  </Text>
                  {unchanged.length > 0 && <Text style={styles.description}>{unchanged.length} unchanged</Text>}
                </View>
                {choosable.length > 0 && (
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
                    const badgeColor = row.kind === "deleted" ? theme.error : theme.primary;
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
                          {nameOf(row)}
                        </Text>
                        {row.locked && (
                          <MaterialCommunityIcons name="lock-outline" size={18} color={theme.onSurfaceVariant} />
                        )}
                        {(row.kind === "new" || row.kind === "deleted") && (
                          <Text style={[styles.badge, { color: badgeColor, borderColor: badgeColor }]}>
                            {row.kind === "new" ? "New" : "Deleted"}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          </Fragment>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.footerRow}>
          <Text style={[styles.description, styles.summary]}>{backup === null ? "" : summary}</Text>
          <Pressable
            disabled={!canRestore}
            onPress={restore}
            android_ripple={{ foreground: true, color: theme.elevation3 }}
            style={[
              styles.restoreButton,
              { backgroundColor: canRestore ? theme.primary : withAlpha(theme.onSurface, 0.12) },
            ]}
          >
            <Text style={[styles.restoreText, { color: canRestore ? theme.onPrimary : theme.onSurfaceDisabled }]}>
              Restore
            </Text>
          </Pressable>
        </View>
        <Inset type="bottom" />
      </View>
    </SafeAreaView>
  );
};

export const getStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      padding: 12,
      gap: 12,
    },
    file: {
      paddingHorizontal: 4,
      gap: 2,
    },
    card: {
      backgroundColor: theme.elevation1,
      borderRadius: 12,
      overflow: "hidden",
      borderWidth: theme.black ? StyleSheet.hairlineWidth : 0,
      borderColor: theme.outlineVariant,
    },
    problems: {
      flexDirection: "row",
      gap: 12,
      padding: 16,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    activityRow: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.outlineVariant,
      paddingVertical: 10,
    },
    activitiesHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    title: {
      fontSize: 16,
      color: theme.onSurface,
    },
    description: {
      fontSize: 14,
      color: theme.onSurfaceVariant,
    },
    dot: {
      width: 12,
      height: 12,
      borderRadius: 6,
    },
    badge: {
      fontSize: 12,
      fontWeight: "500",
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 1,
    },
    chip: {
      borderWidth: 1,
      borderColor: theme.outline,
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    chipText: {
      color: theme.primary,
      fontSize: 14,
      fontWeight: "500",
    },
    summary: {
      flex: 1,
    },
    footerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingBottom: 12,
    },
    footer: {
      backgroundColor: theme.elevation2,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.outlineVariant,
      paddingHorizontal: 16,
      paddingTop: 12,
    },
    restoreButton: {
      borderRadius: 22,
      paddingHorizontal: 28,
      paddingVertical: 12,
      overflow: "hidden",
    },
    restoreText: {
      fontSize: 15,
      fontWeight: "600",
    },
  });

export default RestoreBackup;
