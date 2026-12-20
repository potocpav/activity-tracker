import { StyleSheet, View, Appearance } from "react-native";
import { NavigationContainer, DefaultTheme, DarkTheme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import Activities from "./Screens/Activities";
import useStore from "./Model/Store";
import Activity from "./Screens/Activity";
import Settings from "./Screens/Settings";
import EditDataPoint from "./Screens/EditDataPoint";
import BleScaleInput from "./Screens/BleScaleInput";
import EditActivity from "./Screens/EditActivity";
import ThemeSelectionDialog from "./Screens/ThemeSelectionDialog";
import ActivityData from "./Screens/ActivityData";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useAppTheme } from "./Model/Theme";
import { SafeAreaProvider } from "react-native-safe-area-context";
import EditStat from "./Screens/EditStat";
import EditFilter from "./Screens/EditFilter";
import EditTabs from "./Screens/EditTabs";
import RestoreBackup from "./Screens/RestoreBackup";
import ExportData from "./Screens/ExportData";
import BleConnectionModal from "./Components/BleConnectionModal";
import DragUnlockOverlay from "./Components/DragUnlockOverlay";
import { enableFreeze } from "react-native-screens";
import "expo-font";

// Suspend re-rendering of unfocused (mounted but not visible) screens until
// they are focused again. They re-render from current store state on refocus,
// so data stays correct while avoiding wasted work behind modals / other tabs.
enableFreeze(true);

// React Navigation insists on a fonts block; the app uses the system font throughout.
const navigationFonts = {
  regular: { fontFamily: "System", fontWeight: "400" as const },
  medium: { fontFamily: "System", fontWeight: "500" as const },
  bold: { fontFamily: "System", fontWeight: "700" as const },
  heavy: { fontFamily: "System", fontWeight: "900" as const },
};

const App = () => {
  const Stack = createNativeStackNavigator();
  const theme = useAppTheme();
  const blackBackground = useStore((state: any) => state.blackBackground);
  Appearance.setColorScheme(theme.variant);

  // React Navigation's own colors, mapped from the app theme.
  const navigationBase = theme.variant === "light" ? DefaultTheme : DarkTheme;
  const navigationTheme = {
    ...navigationBase,
    colors: {
      ...navigationBase.colors,
      primary: theme.primary,
      background: theme.background,
      card: theme.variant === "dark" && blackBackground ? theme.surface : theme.elevation2,
      text: theme.onSurface,
      border: theme.outline,
      notification: theme.error,
    },
    fonts: navigationFonts,
  };

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView>
        <View style={[styles.container]}>
          <NavigationContainer theme={navigationTheme}>
            <Stack.Navigator
              screenOptions={{
                // Plain screens; the themed screens set their own header color.
                headerStyle: { backgroundColor: theme.variant === "light" ? theme.surfaceVariant : theme.header },
              }}
            >
              <Stack.Group>
                <Stack.Screen name="Activities" component={Activities} options={{ title: "Activities" }} />
                <Stack.Screen name="Activity" component={Activity} />
                <Stack.Screen name="ActivityData" component={ActivityData} options={{ title: "Data Points" }} />
                <Stack.Screen name="Settings" component={Settings} options={{ title: "Settings" }} />
                <Stack.Screen name="EditTabs" component={EditTabs} options={{ title: "Tabs" }} />
                <Stack.Screen
                  name="RestoreBackup"
                  component={RestoreBackup as any}
                  options={{ title: "Restore Backup" }}
                />
                <Stack.Screen name="ExportData" component={ExportData} options={{ title: "Export Data" }} />
              </Stack.Group>
              <Stack.Group screenOptions={{ presentation: "modal" }}>
                <Stack.Screen name="EditDataPoint" component={EditDataPoint} options={{ title: "Edit Data Point" }} />
                <Stack.Screen name="BleScaleInput" component={BleScaleInput} options={{ title: "Progressor" }} />
                <Stack.Screen
                  name="BleConnectionModal"
                  component={BleConnectionModal}
                  options={{ title: "Connect Device" }}
                />
                <Stack.Screen name="EditActivity" component={EditActivity} options={{ title: "Edit Activity" }} />
                <Stack.Screen
                  name="ThemeSelection"
                  component={ThemeSelectionDialog}
                  options={{ title: "Select Theme" }}
                />
                <Stack.Screen name="EditStat" component={EditStat} options={{ title: "Edit Stat" }} />
                <Stack.Screen name="EditFilter" component={EditFilter} options={{ title: "Filter & Sort" }} />
              </Stack.Group>
            </Stack.Navigator>
          </NavigationContainer>
          <DragUnlockOverlay />
        </View>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default App;
