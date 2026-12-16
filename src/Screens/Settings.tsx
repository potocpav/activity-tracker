import { Fragment, useEffect } from "react";
import { ScrollView, ToastAndroid, Alert, Linking } from "react-native";
import { useNavigation } from "@react-navigation/native";
import useStore, { partialize } from "../Model/Store";
import { version, migrate } from "../Model/Migrations";
import { File, Paths, EncodingType } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { useAppTheme } from "../Model/Theme";
import { Button, Switch } from "../Components/Element";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { ListSection, ListItem, ListIcon } from "../Components/List";
import { SafeAreaView } from "react-native-safe-area-context";
import { allHints, ActivityType, DataPoint, Unit, NewActivity, dayToISO, defaultDataFilter } from "../Model/StoreTypes";
import * as D from "../Model/Date";
import { SystemBars } from "../Components/SystemBars";
import * as SQLite from "expo-sqlite";
import { defaultGraphs, defaultCalendar, defaultStats } from "../Model/DefaultActivity";
import * as Crypto from "expo-crypto";
import { authenticate, deauthenticate, useAuthenticated } from "../Model/useAuthenticated";

const Settings = () => {
  const navigation = useNavigation();
  const themeState = useStore((state: any) => state.theme);
  const theme = useAppTheme();
  const blackBackground = useStore((state: any) => state.blackBackground);
  const setBlackBackground = useStore((state: any) => state.setBlackBackground);
  const weekStart = useStore((state: any) => state.weekStart);
  const setWeekStart = useStore((state: any) => state.setWeekStart);
  const hideLockedActivities = useStore((state: any) => state.hideLockedActivities);
  const setHideLockedActivities = useStore((state: any) => state.setHideLockedActivities);
  const forceBiometrics = useStore((state: any) => state.forceBiometrics);
  const setForceBiometrics = useStore((state: any) => state.setForceBiometrics);
  const exportLockedActivities = useStore((state: any) => state.exportLockedActivities);
  const setExportLockedActivities = useStore((state: any) => state.setExportLockedActivities);
  const state = useStore((state: any) => state);
  const setState = useStore((state: any) => state.setState);
  const addActivityTab = useStore((state: any) => state.addActivityTab);
  const activeHints = useStore((state: any) => state.activeHints);
  const showHints = useStore((state: any) => state.showHints);
  const setShowHints = useStore((state: any) => state.setShowHints);
  const activateAllHints = useStore((state: any) => state.activateAllHints);
  const authenticated = useAuthenticated();
  const isAnyActivityLocked = useStore((state: any) => state.isAnyActivityLocked);

  const lockActivities = () => {
    deauthenticate();
    ToastAndroid.show("Activities locked", ToastAndroid.SHORT);
  };

  useEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        authenticated ? (
          <Button onPress={lockActivities}>
            <MaterialCommunityIcons name="lock-open-variant" size={24} color={theme.onSurface} />
          </Button>
        ) : null,
    });
  }, [navigation, authenticated, theme]);

  // Guards the actions that expose or weaken the locked activities. A no-op prompt
  // when the user has already authenticated.
  const withAuthentication = async (action: () => void) => {
    if (isAnyActivityLocked()) {
      if (await authenticate()) {
        action();
      }
    } else {
      action();
    }
  };

  const openThemeSelection = () => {
    (navigation as any).navigate("ThemeSelection", { currentTheme: themeState });
  };

  const toggleHideLockedActivities = () => withAuthentication(() => setHideLockedActivities(!hideLockedActivities));

  const toggleForceBiometrics = () => withAuthentication(() => setForceBiometrics(!forceBiometrics));

  // Turning this off only hides data, and turning it on still guards the export itself,
  // so the toggle needs no authentication.
  const toggleExportLockedActivities = () => setExportLockedActivities(!exportLockedActivities);

  const exportData = async () => {
    const exported = exportLockedActivities
      ? state
      : {
          ...state,
          activities: Object.fromEntries(
            Object.entries(state.activities).filter(([_, activity]) => !(activity as ActivityType).locked),
          ),
        };
    const data = JSON.stringify({ ...partialize(exported), version: version }, null, 2);
    const file = new File(Paths.cache, `activities-${dayToISO(D.today())}.json`);
    try {
      if (file.exists) {
        file.delete();
      }
      file.create(); // can throw an error if the file already exists or no permission to create it
      file.write(data, { encoding: EncodingType.UTF8 });

      await Sharing.shareAsync(file.uri, {
        dialogTitle: "Export Activities",
        mimeType: "application/json",
      });
    } catch (error) {
      console.error(error);
    }
    if (file.exists) {
      file.delete();
    }
  };

  const importData = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/json",
      copyToCacheDirectory: true,
    });
    if (!result.canceled) {
      const asset = result.assets[0];

      try {
        const file = new File(asset.uri);
        const contents = await file.text();
        const json = JSON.parse(contents);

        if (json.version === undefined) {
          Alert.alert("Import Error", "Version is missing");
          return;
        }
        let migrated = migrate(json, json.version);

        // Every stored date must read back as a calendar day.
        const unreadable = (Object.values(migrated.activities) as ActivityType[]).flatMap((activity: ActivityType) =>
          activity.dataPoints
            .filter((dp: DataPoint) => D.fromISODate(dp.date) === null)
            .map((dp: DataPoint) => `${activity.name}: "${dp.date}"`),
        );
        if (unreadable.length > 0) {
          const shown = unreadable.slice(0, 5).join("\n");
          const rest = unreadable.length > 5 ? `\n…and ${unreadable.length - 5} more` : "";
          Alert.alert(
            "Import Error",
            `${unreadable.length} data point${unreadable.length === 1 ? " has" : "s have"} an unreadable date. ` +
              `Nothing was imported.\n\n${shown}${rest}`,
          );
          return;
        }

        // sort data points by date
        migrated = {
          ...migrated,
          activities: Object.fromEntries(
            Object.entries(migrated.activities as Record<string, ActivityType>).map(([uuid, activity]) => [
              uuid,
              {
                ...activity,
                dataPoints: [...activity.dataPoints].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
              },
            ]),
          ),
        };

        setState(migrated);
        ToastAndroid.show("Data imported successfully", ToastAndroid.SHORT);
      } catch (error) {
        console.error(error);
        Alert.alert((error as Error).name, (error as Error).message);
        return;
      }
    }
  };

  const importLoopHabitTrackerData = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/zip",
      copyToCacheDirectory: true,
    });
    if (!result.canceled) {
      try {
        const asset = result.assets[0];
        const file = new File(asset.uri);
        const db = SQLite.openDatabaseSync(file.uri);
        const habits = db.getAllSync("SELECT * FROM Habits ORDER BY position ASC");
        const repetitions = db.getAllSync("SELECT * FROM Repetitions ORDER BY timestamp ASC");

        let activities: NewActivity[] = [];

        for (const habit of habits as any) {
          const isNumeric = habit.type === 1;
          const dataPoints = repetitions
            .filter((r: any) => r.habit === habit.id)
            .filter((r: any) => isNumeric || r.value === 2)
            .map((r: any) => {
              const date = dayToISO(D.fromDate(new Date(r.timestamp)));
              const note = r.notes === "" ? {} : { note: r.notes };
              if (isNumeric) {
                return {
                  uuid: Crypto.randomUUID(),
                  date: date,
                  value: r.value / 1000,
                  ...note,
                };
              } else {
                return {
                  uuid: Crypto.randomUUID(),
                  date: date,
                  ...note,
                };
              }
            });

          const unit: Unit = isNumeric
            ? { type: "single", unit: { type: "number", symbol: habit.unit } }
            : { type: "none" };
          const activity: NewActivity = {
            uuid: Crypto.randomUUID(),
            name: habit.name,
            description: habit.question,
            unit: unit,
            dataPoints: dataPoints,
            tags: [],
            color: habit.color,
            stats: defaultStats(unit),
            calendars: [defaultCalendar(unit)],
            graphs: defaultGraphs(unit),
            dataFilter: defaultDataFilter(),
            special: null,
            locked: false,
          };
          activities.push(activity);
        }
        addActivityTab("Loop Habits", activities);
        ToastAndroid.show("Imported habits into a new tab", ToastAndroid.SHORT);
        navigation.navigate("Activities" as never);
      } catch (error) {
        console.error(error);
        Alert.alert((error as Error).name, (error as Error).message);
        return;
      }
    }
  };

  return (
    <Fragment>
      <SystemBars style={theme.variant == "light" ? "dark" : "light"} />
      <ScrollView showsVerticalScrollIndicator={false}>
        <SafeAreaView style={{}} edges={["left", "right", "bottom"]}>
          <ListSection title="Interface">
            <ListItem
              title="Theme"
              description={`Current theme: ${themeState === "system" ? "System" : themeState === "light" ? "Light" : "Dark"}`}
              onPress={openThemeSelection}
              icon="theme-light-dark"
              right={<ListIcon name="chevron-right" />}
            />
            <ListItem
              title="Use pure black in dark theme"
              description="Replaces gray backgrounds with pure black in dark theme. Reduces battery usage in phones with AMOLED screens."
              onPress={() => setBlackBackground(!blackBackground)}
              icon="brightness-6"
              right={<Switch value={blackBackground} onValueChange={() => setBlackBackground(!blackBackground)} />}
            />
            <ListItem
              title="First day of the week"
              description={weekStart == "sunday" ? "Sunday" : "Monday"}
              onPress={() => setWeekStart(weekStart == "sunday" ? "monday" : "sunday")}
              icon="calendar"
            />
          </ListSection>

          <ListSection title="Locked Activities">
            <ListItem
              title="Hide locked activities"
              description="Locked activities can be shown by dragging the settings button down."
              onPress={toggleHideLockedActivities}
              icon="eye-off"
              right={<Switch value={hideLockedActivities} onValueChange={toggleHideLockedActivities} />}
            />
            <ListItem
              title="Force biometrics"
              description="Disallow pattern and password authentication."
              onPress={toggleForceBiometrics}
              icon="fingerprint"
              right={<Switch value={forceBiometrics} onValueChange={toggleForceBiometrics} />}
            />
            <ListItem
              title="Export locked activities"
              description="When off, locked activities are left out of the data export."
              onPress={toggleExportLockedActivities}
              icon="file-lock"
              right={<Switch value={exportLockedActivities} onValueChange={toggleExportLockedActivities} />}
            />
          </ListSection>

          <ListSection title="Data">
            <ListItem
              title="Tabs"
              description="Group activities into tabs: add, rename, reorder or delete them."
              onPress={() => navigation.navigate("EditTabs" as never)}
              icon="tab"
              right={<ListIcon name="chevron-right" />}
            />
            <ListItem
              title="Data Export"
              description={
                exportLockedActivities
                  ? "Generate a backup file that contains all your data. This file can be imported back."
                  : "Generate a backup file that contains all your data except locked activities. This file can be imported back."
              }
              icon="upload"
              onPress={() => (exportLockedActivities ? withAuthentication(exportData) : exportData())}
            />
            <ListItem
              title="Data Import"
              description="Import data from a backup file. This will overwrite all existing data."
              icon="download"
              onPress={importData}
            />
            <ListItem
              title="Import from Loop Habit Tracker"
              description="Import habits from a Loop Habit Tracker backup file."
              icon="refresh"
              onPress={importLoopHabitTrackerData}
            />
          </ListSection>

          <ListSection title="Help">
            <ListItem
              title="Show hints"
              description="Show hints to help you use the app."
              onPress={() => setShowHints(!showHints)}
              icon="lightbulb"
              right={<Switch value={showHints} onValueChange={() => setShowHints(!showHints)} />}
            />
            <ListItem
              title="Activate all hints"
              description="Re-activate dismissed hints."
              onPress={activateAllHints}
              icon="lightbulb-group"
              right={activeHints.length === allHints.length ? <ListIcon name="check" /> : null}
            />
          </ListSection>

          <ListSection title="Links">
            <ListItem
              title="FAQ"
              icon="help-circle"
              right={<ListIcon name="chevron-right" />}
              onPress={() => Linking.openURL("https://potocpav.github.io/activity-tracker/faq")}
            />
            <ListItem
              title="Privacy Policy"
              icon="shield-lock"
              right={<ListIcon name="chevron-right" />}
              onPress={() => Linking.openURL("https://potocpav.github.io/activity-tracker/privacy")}
            />
            <ListItem
              title="Google Play"
              icon="google-play"
              right={<ListIcon name="chevron-right" />}
              onPress={() =>
                Linking.openURL("https://play.google.com/store/apps/details?id=com.pavelpotocek.activitytracker")
              }
            />
            <ListItem
              title="Visit us on GitHub"
              icon="github"
              right={<ListIcon name="chevron-right" />}
              onPress={() => Linking.openURL("https://github.com/potocpav/activity-tracker")}
            />
          </ListSection>
        </SafeAreaView>
      </ScrollView>
    </Fragment>
  );
};

export default Settings;
