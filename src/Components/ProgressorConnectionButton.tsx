import React, { useEffect, useState } from "react";
import { Animated, Text } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Button } from "./Element";
import { disconnect, useProgressor, useProgressorDevices } from "../Model/ProgressorConnection";

// A light green, readable on the activity-coloured header
const CONNECTED_GREEN = "#69F0AE";

/** A pulsing icon, while searching for a device */
const Pulsing = ({ children }: { children: React.ReactNode }) => {
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.3, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
};

/**
 * The Progressor screen's header button: what the connection is doing. Tapping it opens
 * Connect Device, where the connected device shows its battery and Disconnect; while
 * connecting, it cancels.
 */
const ProgressorConnectionButton = ({ color, onOpenDevices }: { color: string; onOpenDevices: () => void }) => {
  const bluetooth = useProgressor((state) => state.bluetooth);
  const status = useProgressor((state) => state.status);
  const device = useProgressor((state) => state.device);
  const paused = useProgressor((state) => state.autoConnectPaused);
  const hasRemembered = useProgressorDevices((state) => state.remembered.length > 0);

  const label = (text: string) => (
    <Text numberOfLines={1} style={{ color, fontSize: 16, fontWeight: "600", maxWidth: 150 }}>
      {text}
    </Text>
  );

  if (status === "connected" && device !== null) {
    return (
      <Button onPress={onOpenDevices}>
        <MaterialCommunityIcons name="bluetooth-connect" size={22} color={CONNECTED_GREEN} />
      </Button>
    );
  }
  if (status === "connecting") {
    return (
      <Button onPress={() => disconnect()}>
        {label("Connecting…")}
        <Pulsing>
          <MaterialCommunityIcons name="bluetooth" size={22} color={color} />
        </Pulsing>
      </Button>
    );
  }
  if (bluetooth === "off") {
    return (
      <Button onPress={onOpenDevices}>
        {label("Bluetooth off")}
        <MaterialCommunityIcons name="bluetooth-off" size={22} color={color} />
      </Button>
    );
  }
  if (hasRemembered && !paused) {
    return (
      <Button onPress={onOpenDevices}>
        {label("Searching…")}
        <Pulsing>
          <MaterialCommunityIcons name="bluetooth" size={22} color={color} />
        </Pulsing>
      </Button>
    );
  }
  return (
    <Button onPress={onOpenDevices}>
      {label("Connect")}
      <MaterialCommunityIcons name="bluetooth" size={22} color={color} />
    </Button>
  );
};

export default ProgressorConnectionButton;
