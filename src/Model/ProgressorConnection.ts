import { useEffect } from "react";
import { AppState, PermissionsAndroid, Platform, ToastAndroid } from "react-native";
import * as ExpoDevice from "expo-device";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BleManager, Device, ScanMode, State as BluetoothState, Subscription } from "react-native-ble-plx";
import { base64 } from "./base64";
import {
  RecordingClock,
  RememberedDevice,
  Sample,
  clockSamples,
  commandQueue,
  newClock,
  parsePacket,
  rememberDevice,
  shouldAutoConnect,
  tared,
  tareOffset,
} from "./Progressor";

// The connection to a Tindeq Progressor, kept outside React: one device at a time, its
// commands run in order, and recordings that can't get mixed up with each other.

const DATA_SERVICE_UUID = "7e4e1701-1ea6-40c9-9dcc-13d34ffead57";
const DATA_CHARACTERISTIC_UUID = "7e4e1702-1ea6-40c9-9dcc-13d34ffead57";
const CONTROL_CHARACTERISTIC_UUID = "7e4e1703-1ea6-40c9-9dcc-13d34ffead57";

const COMMAND = { tare: 0x64, start: 0x65, stop: 0x66, battery: 0x6f } as const;

export type ConnectionState = {
  bluetooth: "on" | "off" | "unknown";
  status: "idle" | "connecting" | "connected";
  // The device connected or being connected to
  device: RememberedDevice | null;
  recording: boolean;
  batteryMillivolts: number | null;
  // Progressors seen by the scan while Connect Device is open
  found: RememberedDevice[];
  // The user disconnected: don't reconnect by itself until the screen is opened again
  autoConnectPaused: boolean;
};

export const useProgressor = create<ConnectionState>(() => ({
  bluetooth: "unknown",
  status: "idle",
  device: null,
  recording: false,
  batteryMillivolts: null,
  found: [],
  autoConnectPaused: false,
}));

type DevicesState = {
  remembered: RememberedDevice[];
  forget: (id: string) => void;
};

/** Devices connected to before, which the app connects to by itself when they show up */
export const useProgressorDevices = create<DevicesState>()(
  persist(
    (set) => ({
      remembered: [],
      forget: (id: string) => set((state) => ({ remembered: state.remembered.filter((d) => d.id !== id) })),
    }),
    {
      name: "progressorDevices",
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ remembered: state.remembered }),
    },
  ),
);

/** Resolves once the remembered devices are read from storage */
const devicesLoaded = (): Promise<void> =>
  useProgressorDevices.persist.hasHydrated()
    ? Promise.resolve()
    : new Promise((resolve) => {
        const unsubscribe = useProgressorDevices.persist.onFinishHydration(() => {
          unsubscribe();
          resolve();
        });
      });

const set = useProgressor.setState;
const get = useProgressor.getState;

let manager: BleManager | null = null;
let connected: Device | null = null;
let monitor: Subscription | null = null;
let disconnectWatch: Subscription | null = null;
// Bumped on every connect and disconnect, so that a late connect result is ignored
let attempt = 0;
const enqueue = commandQueue((e) => console.warn("Progressor command failed", e));

// The current recording
type Listener = (samples: Sample[]) => void;
let listener: Listener | null = null;
let clock: RecordingClock = newClock();
// Raw samples of the last second, for software tare
let recent: Sample[] = [];
let softwareTare = 0;
let lowPowerShown = false;

// Who wants a scan: the Progressor screen (to connect to remembered devices), Connect Device (to list all)
let autoRequests = 0;
let discoverRequests = 0;
let scanning = false;
let scanRetry: ReturnType<typeof setTimeout> | null = null;
let permission: "unknown" | "granted" | "denied" = "unknown";

const bleManager = (): BleManager => {
  if (manager === null) {
    manager = new BleManager();
    manager.onStateChange((state) => {
      const bluetooth =
        state === BluetoothState.PoweredOn ? "on" : state === BluetoothState.Unknown ? "unknown" : "off";
      set({ bluetooth });
      if (bluetooth !== "on") scanning = false;
      updateScan();
    }, true);
    // Recording doesn't go on in the background, where the app may be stopped at any time
    AppState.addEventListener("change", (next) => {
      if (next === "background" && get().recording) stopRecording();
    });
  }
  return manager;
};

const deviceName = (device: Device): string => device.localName ?? device.name ?? device.id;
const isProgressor = (device: Device) => (device.localName ?? device.name ?? "").startsWith("Progressor");

const requestPermissions = async (): Promise<boolean> => {
  if (Platform.OS !== "android") return true;
  const asked =
    (ExpoDevice.platformApiLevel ?? -1) < 31
      ? [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]
      : [
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        ];
  const results = await PermissionsAndroid.requestMultiple(asked);
  return asked.every((p) => results[p] === PermissionsAndroid.RESULTS.GRANTED);
};

const ensurePermissions = async (): Promise<boolean> => {
  if (permission !== "granted") permission = (await requestPermissions()) ? "granted" : "denied";
  return permission === "granted";
};

const wantsAutoConnect = () =>
  autoRequests > 0 &&
  get().status === "idle" &&
  !get().autoConnectPaused &&
  useProgressorDevices.getState().remembered.length > 0;

/** Starts or stops the scan to match who wants it */
const updateScan = () => {
  const ble = bleManager();
  const want = permission === "granted" && get().bluetooth === "on" && (discoverRequests > 0 || wantsAutoConnect());
  if (want && !scanning) {
    scanning = true;
    ble.startDeviceScan(null, { scanMode: ScanMode.Balanced }, (error, device) => {
      if (error) {
        // Android refuses scans started too often; try again a bit later
        console.warn("Progressor scan failed", error.message);
        scanning = false;
        if (scanRetry === null) {
          scanRetry = setTimeout(() => {
            scanRetry = null;
            updateScan();
          }, 5000);
        }
        return;
      }
      if (device === null || !isProgressor(device)) return;
      const seen = { id: device.id, name: deviceName(device) };
      if (discoverRequests > 0 && !get().found.some((d) => d.id === seen.id)) {
        set({ found: [...get().found, seen] });
      }
      if (wantsAutoConnect() && shouldAutoConnect(useProgressorDevices.getState().remembered, seen.id)) {
        connect(seen, false);
      }
    });
  } else if (!want && scanning) {
    ble.stopDeviceScan();
    scanning = false;
  }
};

const cleanUp = () => {
  monitor?.remove();
  disconnectWatch?.remove();
  monitor = null;
  disconnectWatch = null;
  connected = null;
  listener = null;
  recent = [];
  softwareTare = 0;
};

/** Connects to a device; `manual` when the user picked it, to say when it fails */
export const connect = async (device: RememberedDevice, manual: boolean) => {
  const ble = bleManager();
  if (get().status !== "idle") await disconnect(false);
  const mine = ++attempt;
  set({ status: "connecting", device, batteryMillivolts: null, autoConnectPaused: false });
  if (scanning && discoverRequests === 0) {
    ble.stopDeviceScan();
    scanning = false;
  }
  try {
    const d = await ble.connectToDevice(device.id, { timeout: 10000 });
    await d.discoverAllServicesAndCharacteristics();
    if (mine !== attempt) {
      await ble.cancelDeviceConnection(device.id).catch(() => {});
      return;
    }
    connected = d;
    useProgressorDevices.setState((state) => ({ remembered: rememberDevice(state.remembered, device) }));
    disconnectWatch = ble.onDeviceDisconnected(device.id, () => {
      if (mine === attempt) lost();
    });
    monitor = d.monitorCharacteristicForService(
      DATA_SERVICE_UUID,
      DATA_CHARACTERISTIC_UUID,
      (error, characteristic) => {
        if (error || !characteristic?.value) return;
        onPacket(base64.parse(characteristic.value));
      },
    );
    set({ status: "connected" });
    // No scanning while connected, unless Connect Device is open
    updateScan();
    send(COMMAND.battery);
  } catch (e) {
    if (mine !== attempt) return;
    console.warn("Progressor connection failed", e);
    cleanUp();
    set({ status: "idle", device: null, recording: false });
    if (manual) ToastAndroid.show(`Could not connect to ${device.name}`, ToastAndroid.SHORT);
    // The scan picks it up again once it shows up
    setTimeout(updateScan, 1000);
  }
};

/** The device went away by itself: out of range, switched off, Bluetooth off */
const lost = () => {
  const name = get().device?.name ?? "Progressor";
  attempt++;
  cleanUp();
  set({ status: "idle", device: null, recording: false });
  ToastAndroid.show(`${name} disconnected`, ToastAndroid.SHORT);
  // A device just switched back on takes a moment to advertise
  setTimeout(updateScan, 1000);
};

/** Disconnects, or stops connecting; `byUser` keeps the app from reconnecting by itself */
export const disconnect = async (byUser = true) => {
  const id = get().device?.id;
  attempt++;
  cleanUp();
  set({ status: "idle", device: null, recording: false, ...(byUser ? { autoConnectPaused: true } : {}) });
  if (id !== undefined)
    await bleManager()
      .cancelDeviceConnection(id)
      .catch(() => {});
  updateScan();
};

const send = (command: number) => {
  const device = connected;
  if (device === null) return Promise.resolve(undefined);
  return enqueue(() =>
    device.writeCharacteristicWithoutResponseForService(
      DATA_SERVICE_UUID,
      CONTROL_CHARACTERISTIC_UUID,
      base64.stringify([command]),
    ),
  );
};

const onPacket = (bytes: Uint8Array) => {
  const packet = parsePacket(bytes);
  if (packet.type === "battery") {
    set({ batteryMillivolts: packet.millivolts });
  } else if (packet.type === "lowPower") {
    if (!lowPowerShown) ToastAndroid.show("Progressor battery is low", ToastAndroid.LONG);
    lowPowerShown = true;
  } else if (packet.type === "weight" && packet.samples.length > 0) {
    // Packets of a stopped recording may still arrive; they are dropped
    if (!get().recording || listener === null) return;
    let samples: Sample[];
    [clock, samples] = clockSamples(clock, packet.samples);
    recent = [...recent, ...samples].filter((s) => s.t >= samples[samples.length - 1].t - 1);
    listener(tared(samples, softwareTare));
  }
};

/** Starts a recording, whose samples go to `onSamples` until it stops */
export const startRecording = (onSamples: Listener) => {
  if (connected === null || get().recording) return;
  listener = onSamples;
  clock = newClock();
  recent = [];
  set({ recording: true });
  send(COMMAND.start);
};

export const stopRecording = () => {
  if (!get().recording) return;
  listener = null;
  set({ recording: false });
  send(COMMAND.stop);
};

/**
 * Zeroes the scale. The device can't tare while measuring, so a recording is zeroed in
 * software, on the last 0.3 s; otherwise the device tares itself.
 */
export const tare = () => {
  if (connected === null) return;
  if (get().recording) {
    softwareTare = tareOffset(recent) ?? softwareTare;
  } else {
    softwareTare = 0;
    send(COMMAND.tare);
  }
};

export const requestBattery = () => send(COMMAND.battery);

/**
 * Keeps the scan going while the calling screen is open: "auto" connects to remembered
 * devices as they show up, "discover" lists every Progressor nearby.
 */
// Counted here, outside the hook: the React Compiler won't compile a hook that changes module variables
const requestScan = (kind: "auto" | "discover", delta: 1 | -1) => {
  if (kind === "auto") autoRequests += delta;
  else discoverRequests += delta;
};

export const useProgressorScan = (kind: "auto" | "discover") => {
  useEffect(() => {
    bleManager();
    requestScan(kind, 1);
    set(kind === "auto" ? { autoConnectPaused: false } : { found: [] });
    let active = true;
    devicesLoaded().then(async () => {
      // Ask for permissions on opening the screen only when there is something to connect to
      if (kind === "discover" || useProgressorDevices.getState().remembered.length > 0) await ensurePermissions();
      if (active) updateScan();
    });
    return () => {
      active = false;
      requestScan(kind, -1);
      updateScan();
    };
  }, [kind]);
};
