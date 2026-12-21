import { FC, useEffect } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Theme, useAppTheme } from "../Model/Theme";
import { RememberedDevice } from "../Model/Progressor";
import {
  connect,
  disconnect,
  requestBattery,
  useProgressor,
  useProgressorDevices,
  useProgressorScan,
} from "../Model/ProgressorConnection";
import { SystemBars } from "./SystemBars";

/**
 * Connect Device: the devices connected to before, which the app connects to by itself,
 * and the Progressors nearby, to connect to one for the first time.
 */
const BleConnectionModal: FC<{ navigation: any }> = ({ navigation }) => {
  const theme = useAppTheme();
  const styles = getStyles(theme);
  useProgressorScan("discover");
  const bluetooth = useProgressor((state) => state.bluetooth);
  const status = useProgressor((state) => state.status);
  const current = useProgressor((state) => state.device);
  const found = useProgressor((state) => state.found);
  const battery = useProgressor((state) => state.batteryMillivolts);
  // A fresh battery reading for the connected device
  useEffect(() => {
    if (status === "connected") requestBattery();
  }, [status]);
  const remembered = useProgressorDevices((state) => state.remembered);
  const forget = useProgressorDevices((state) => state.forget);
  const nearby = found.filter((d) => !remembered.some((r) => r.id === d.id));

  const pick = (device: RememberedDevice) => {
    if (current?.id !== device.id) connect(device, true);
    navigation.goBack();
  };

  const stateOf = (device: RememberedDevice): string => {
    if (current?.id === device.id) {
      if (status !== "connected") return "Connecting…";
      return battery === null ? "Connected" : `Connected · battery ${(battery / 1000).toFixed(2)} V`;
    }
    return found.some((d) => d.id === device.id) ? "Nearby" : "Not in range";
  };

  // The device's line, then (for the connected device) its own line for Disconnect, as
  // the name, status and buttons don't fit one line on a phone
  const row = (device: RememberedDevice, detail: string | null, onForget: (() => void) | null) => (
    <View key={device.id} style={styles.card}>
      <View style={styles.row}>
        <Pressable
          onPress={() => pick(device)}
          accessibilityRole="button"
          android_ripple={{ color: theme.elevation3 }}
          style={styles.rowMain}
        >
          <MaterialCommunityIcons name="bluetooth" size={22} color={theme.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{device.name}</Text>
            {detail !== null && <Text style={styles.detail}>{detail}</Text>}
          </View>
        </Pressable>
        {onForget !== null && (
          <Pressable
            onPress={onForget}
            accessibilityRole="button"
            accessibilityLabel={`Forget ${device.name}`}
            android_ripple={{ color: theme.elevation3, borderless: true }}
            style={styles.forget}
          >
            <MaterialCommunityIcons name="close" size={22} color={theme.onSurfaceVariant} />
          </Pressable>
        )}
      </View>
      {current?.id === device.id && (
        <View style={styles.actions}>
          <Pressable
            onPress={() => disconnect()}
            accessibilityRole="button"
            android_ripple={{ color: theme.elevation3 }}
            style={styles.disconnect}
          >
            <Text style={styles.disconnectText}>{status === "connected" ? "Disconnect" : "Cancel"}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.surface }]} edges={["left", "right", "bottom"]}>
      <SystemBars style={theme.variant == "light" ? "dark" : "light"} />
      <ScrollView contentContainerStyle={{ gap: 8, padding: 16 }}>
        {bluetooth === "off" && <Text style={styles.warning}>Bluetooth is off. Turn it on to connect.</Text>}

        {remembered.length > 0 && (
          <>
            <Text style={styles.header}>Your devices</Text>
            <Text style={styles.hint}>The app connects to these by itself when they are nearby.</Text>
            {remembered.map((device) =>
              row(device, stateOf(device), () =>
                Alert.alert(`Forget ${device.name}?`, "The app will no longer connect to it by itself.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Forget", style: "destructive", onPress: () => forget(device.id) },
                ]),
              ),
            )}
          </>
        )}

        <Text style={styles.header}>Nearby</Text>
        <Text style={styles.hint}>Make sure the green light is blinking on your Tindeq Progressor.</Text>
        {nearby.length === 0 ? (
          <Text style={styles.detail}>{bluetooth === "on" ? "Searching…" : "—"}</Text>
        ) : (
          nearby.map((device) => row(device, null, null))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    header: {
      color: theme.onSurface,
      fontSize: 16,
      fontWeight: "500",
      marginTop: 8,
    },
    hint: {
      color: theme.onSurfaceVariant,
      fontSize: 13,
    },
    warning: {
      color: theme.error,
      fontSize: 14,
    },
    card: {
      borderRadius: 10,
      backgroundColor: theme.elevation1,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
    },
    // Disconnect's text starts where the name and status do: the row's padding (14), the
    // icon (22) and the gap (12), less the button's own padding (12)
    actions: {
      flexDirection: "row",
      justifyContent: "flex-start",
      paddingLeft: 14 + 22 + 12 - 12,
      paddingBottom: 4,
    },
    rowMain: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    name: {
      color: theme.onSurface,
      fontSize: 16,
    },
    detail: {
      color: theme.onSurfaceVariant,
      fontSize: 13,
    },
    disconnect: {
      height: 40,
      borderRadius: 20,
      overflow: "hidden",
      paddingHorizontal: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    disconnectText: {
      color: theme.primary,
      fontSize: 14,
      fontWeight: "500",
    },
    forget: {
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
    },
  });

export default BleConnectionModal;
