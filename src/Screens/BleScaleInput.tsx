import React, { useState, useEffect, useRef } from "react";
import { StyleSheet, Text, Platform, View, AppState, useWindowDimensions } from "react-native";
import useStore from "../Model/Store";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme, useThemePalette, Theme, withAlpha } from "../Model/Theme";
import { useToday } from "../Model/useToday";
import {
  ActivityType,
  BleScaleWorkoutState,
  DataPoint,
  dayToISO,
  State,
  Tag,
  Unit,
  SubUnit,
} from "../Model/StoreTypes";
import {
  matchFont,
  Text as SkiaText,
  vec,
  Canvas,
  Color,
  SkFont,
  Skia,
  Path,
  LinearGradient,
  RoundedRect,
} from "@shopify/react-native-skia";
import Animated, {
  useSharedValue,
  useFrameCallback,
  useDerivedValue,
  useAnimatedReaction,
  LinearTransition,
  FadeIn,
  SharedValue,
} from "react-native-reanimated";
import { renderLongFormValue } from "../Model/Unit";
import TagGroupSelector from "../Components/TagGroupSelector";
import { allTags, nextTagInGroup } from "../Model/Tags";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import SkiaChart, { xToCanvas, yToCanvas, Rect, Viewport } from "../Components/Chart/SkiaChart";
import { SystemBars } from "../Components/SystemBars";
import SegmentedButtons from "../Components/SegmentedButtons";
import ActionSheet, { ActionSheetRef, FlatList } from "react-native-actions-sheet";
import { DataPointCard, DataPointContainer } from "./ActivityData";
import { dayCmp, findZeroSlice } from "../Model/Activity";
import { useFocusEffect } from "@react-navigation/native";
import { RenderTags } from "../Components/Tags";
import * as Crypto from "expo-crypto";
import { withActivityLock } from "../Components/LockedActivity";
import { scheduleOnRN } from "react-native-worklets";
import { startRecording, stopRecording, tare, useProgressor, useProgressorScan } from "../Model/ProgressorConnection";
import { isWorkoutStale } from "../Model/Progressor";
import ConnectionButton from "../Components/ProgressorConnectionButton";

const fontFamily = Platform.select({ default: "sans-serif" });
// Windows smaller than this both ways (in dp) get the compact layout, without the graph
const COMPACT_BELOW = 600;
const KEEP_AWAKE_TAG = "progressor-recording";
// How many seconds of weight the graph shows
const GRAPH_SECONDS = 10;
const largeFont = matchFont({ fontFamily: fontFamily, fontSize: 24, fontWeight: "bold" });
const mediumFont = matchFont({ fontFamily: fontFamily, fontSize: 18, fontWeight: "bold" });

type BleScaleInputProps = {
  navigation: any;
  route: any;
};

// Narrowed shapes the inner component can rely on once the outer wrapper has
// asserted them (see the assertions in BleScaleInput at the bottom of the file).
type BleScaleActivity = Omit<ActivityType, "unit"> & { unit: Extract<Unit, { type: "multiple" }> };
type WeightSubUnit = Extract<SubUnit, { type: "weight" }>;
type TimeSubUnit = Extract<SubUnit, { type: "time" }>;

type BleScaleInputInnerProps = {
  navigation: any;
  route: any;
  activity: BleScaleActivity;
  weightUnit: WeightSubUnit;
  timeUnit: TimeSubUnit;
};

type ScaleInput = {
  t0: number | null;
  tLast: number | null;
  max: number;
  dataPoints: { w: number; t: number }[];
  currentPull: CurrentPull;
};

type ScaleDataPoint = { w: number; t: number };

type CurrentPull = { t0: number; wSum: number; wCount: number; wMax: number; wMin: number; active: boolean };

type PastPull = { t0: number; t1: number; wAvg: number };

const labelFont = matchFont({ fontFamily: fontFamily, fontSize: 12, fontWeight: "bold" });

const pullLabelText = (w: number, seconds: number, unit: string) => {
  "worklet";
  return `${w.toFixed(1)} ${unit} · ${seconds.toFixed(1)} s`;
};

// Keeps a label this far from the graph's right edge
const LABEL_EDGE_MARGIN = 8;

/** A pull label's left edge: centred over the pull, unless that would cross the right edge */
const labelX = (x0: number, x1: number, width: number, viewport: Viewport) => {
  "worklet";
  return Math.min((x0 + x1) / 2 - width / 2, viewport.right - LABEL_EDGE_MARGIN - width);
};

type LabelProps = {
  view: SharedValue<Rect>;
  viewport: SharedValue<Viewport>;
  unit: string;
  color: string | SharedValue<string>;
  // Behind the text, so that it reads over the line
  background: string;
};

/** A label's text over a rounded, semi-transparent box */
const LabelText = ({
  x,
  y,
  text,
  color,
  background,
}: {
  x: SharedValue<number>;
  y: SharedValue<number>;
  text: SharedValue<string>;
  color: string | SharedValue<string>;
  background: string;
}) => {
  const box = useDerivedValue(() => {
    if (text.value === "" || isNaN(x.value) || isNaN(y.value)) return Skia.RRectXY(Skia.XYWHRect(0, 0, 0, 0), 0, 0);
    const bounds = labelFont.measureText(text.value);
    const padX = 4;
    const padY = 2;
    return Skia.RRectXY(
      Skia.XYWHRect(x.value - padX, y.value + bounds.y - padY, bounds.width + 2 * padX, bounds.height + 2 * padY),
      4,
      4,
    );
  });
  return (
    <>
      <RoundedRect rect={box} color={background} />
      <SkiaText x={x} y={y} text={text} font={labelFont} color={color} />
    </>
  );
};

/** A finished pull's average and length, above its average line */
const PullLabel = ({
  pulls,
  index,
  view,
  viewport,
  unit,
  color,
  background,
}: LabelProps & { pulls: SharedValue<PastPull[]>; index: number }) => {
  const text = useDerivedValue(() => {
    const pull = pulls.value[index];
    return pull === undefined ? "" : pullLabelText(pull.wAvg, pull.t1 - pull.t0, unit);
  });
  const x = useDerivedValue(() => {
    const pull = pulls.value[index];
    if (pull === undefined) return NaN;
    const x0 = xToCanvas(view.value, viewport.value, pull.t0);
    const x1 = xToCanvas(view.value, viewport.value, pull.t1);
    return labelX(x0, x1, labelFont.measureText(text.value).width, viewport.value);
  });
  const y = useDerivedValue(() => {
    const pull = pulls.value[index];
    return pull === undefined ? NaN : yToCanvas(view.value, viewport.value, pull.wAvg) - 6;
  });
  return <LabelText x={x} y={y} text={text} color={color} background={background} />;
};

/** The active pull's average and length so far, ending at its growing edge */
const ActivePullLabel = ({
  pull,
  tx,
  view,
  viewport,
  unit,
  color,
  background,
}: LabelProps & {
  pull: SharedValue<{ pullActive: boolean; pullWeight: number; pullT0: number; pullTime: number }>;
  tx: SharedValue<number>;
}) => {
  const text = useDerivedValue(() =>
    pull.value.pullActive ? pullLabelText(pull.value.pullWeight, pull.value.pullTime, unit) : "",
  );
  const x = useDerivedValue(() => {
    if (!pull.value.pullActive) return NaN;
    const x0 = xToCanvas(view.value, viewport.value, pull.value.pullT0);
    const x1 = xToCanvas(view.value, viewport.value, tx.value);
    // Centred like a finished pull's, so it doesn't jump when the pull ends
    return labelX(x0, x1, labelFont.measureText(text.value).width, viewport.value);
  });
  const y = useDerivedValue(() =>
    pull.value.pullActive ? yToCanvas(view.value, viewport.value, pull.value.pullWeight) - 6 : NaN,
  );
  return <LabelText x={x} y={y} text={text} color={color} background={background} />;
};

const CenteredAnimatedText = ({
  longestText,
  text,
  font,
  color,
}: {
  longestText: string;
  text: SharedValue<string> | string;
  font: SkFont;
  color: Color;
}) => {
  const largeTextBox = font.measureText(longestText);
  const padding = 2;

  const textOffsetX = useDerivedValue(() => {
    return (largeTextBox.width - font.measureText(typeof text === "string" ? text : text.value).width) / 2 + padding;
  });

  return (
    <Canvas style={{ width: largeTextBox.width + padding * 2, height: largeTextBox.height + padding * 2 }}>
      <SkiaText text={text} font={font} color={color} x={textOffsetX} y={-largeTextBox.y + padding} />
    </Canvas>
  );
};

const BleScaleInputInner: React.FC<BleScaleInputInnerProps> = ({
  route,
  navigation,
  activity,
  weightUnit,
  timeUnit,
}) => {
  const { activityUuid } = route.params;
  const updateActivityDataPoint = useStore((state: any) => state.updateActivityDataPoint);
  const theme = useAppTheme(activity.color);
  const palette = useThemePalette();
  const today = useToday();

  const styles = getStyles(theme);
  useProgressorScan("auto");
  const connected = useProgressor((state) => state.status === "connected");
  const recording = useProgressor((state) => state.recording);
  const dimensions = useWindowDimensions();
  // Compact, for split screen: too small both ways for the graph, so it is left out
  const layout: "portrait" | "landscape" | "compact" =
    dimensions.width < COMPACT_BELOW && dimensions.height < COMPACT_BELOW
      ? "compact"
      : dimensions.width < dimensions.height
        ? "portrait"
        : "landscape";
  const isPortrait = layout === "portrait";

  const workoutState: BleScaleWorkoutState | null = useStore((state: any) => state.bleScaleWorkoutState);
  const setWorkoutState: (workoutState: BleScaleWorkoutState | null) => void = useStore(
    (state: any) => state.setBleScaleWorkoutState,
  );
  const recordingState = recording ? "recording" : "stopped";

  const pastPulls = useSharedValue<PastPull[]>([]);

  const insets = useSafeAreaInsets();
  const actionSheetRef = useRef<ActionSheetRef>(null);

  const scaleInput = useSharedValue<ScaleInput>({
    t0: null,
    tLast: null,
    max: 0,
    dataPoints: [],
    currentPull: { t0: 0, wSum: 0, wCount: 0, wMax: 0, wMin: 0, active: false },
  });
  const [newDataPoint, setNewDataPoint] = useState<DataPoint | null>(null);
  let pastDataPoints: { dataPoint: DataPoint | null; index: number }[] = activity.dataPoints
    .map((dp: DataPoint, i: number) => ({ dataPoint: dp, index: i }))
    .slice(...findZeroSlice(activity.dataPoints, (dp) => dayCmp(dp, today)));
  pastDataPoints.push({ dataPoint: null, index: NaN });
  pastDataPoints.reverse();
  // pastDataPoints = pastDataPoints.slice(0, 55);

  const [inputTags, setInputTags] = useState<string[]>([]);

  const weightInLb = (activity.unit.values[0] as any).unit?.unit === "lb";
  const minPullWeight = activity.special?.minWeight ?? NaN;
  const minPullDuration = 2.5;
  const solidBandColor = withAlpha(theme.secondary, 0.2);
  const faintBandColor = withAlpha(theme.secondary, 0.1);
  const solidLineColor = theme.secondary;
  const faintLineColor = withAlpha(theme.secondary, 0.5);
  const faintLabelColor = withAlpha(theme.secondary, 0.8);
  const showAbovePullWeight = minPullWeight;
  const showAfterDuration = 0.1;
  const thresholdWeight = 0.6; // % of peak maximum

  const tx = useSharedValue(0);
  // The scale's top: room above the highest weight shown, and above the threshold line so
  // that it stays in view
  const threshold = isNaN(minPullWeight) ? 0 : minPullWeight;
  const scaleTarget = (maxWeight: number) => {
    "worklet";
    return Math.max(threshold * 1.25, maxWeight * 1.1, 0.1);
  };
  const yMax = useSharedValue(scaleTarget(0));
  const viewport = useSharedValue<Viewport>({ left: 0, right: 0, top: 0, bottom: 0 });

  const pullIndicators = useDerivedValue(() => {
    const state = scaleInput.value;
    if (state.currentPull.active) {
      const w = state.currentPull.wSum / state.currentPull.wCount;
      const t = tx.value - state.currentPull.t0 - (state.t0 ?? 0);
      // const t = state.dataPoints[state.dataPoints.length - 1].t - state.currentPull.t0;
      if (w > showAbovePullWeight && t > showAfterDuration) {
        return { pullActive: true, pullWeight: w, pullT0: state.currentPull.t0 + (state.t0 ?? 0), pullTime: t };
      } else {
        return { pullActive: false, pullWeight: 0, pullT0: 0, pullTime: 0 };
      }
    } else {
      return { pullActive: false, pullWeight: 0, pullT0: 0, pullTime: 0 };
    }
  });

  const openConnectionModal = () => navigation.navigate("BleConnectionModal");

  // Not routed through a ref to the latest pushDataPoints: that made the React Compiler
  // skip this screen, and recording lagged by seconds. pushDataPoints reads no state that
  // changes during a recording.
  const onDataUpdate = (data: ScaleDataPoint[]) => pushDataPoints(data);

  // While recording, the workout state isn't written: every write saves the whole store.
  // When recording stops (Pause, leaving, the background, a lost device), the rest start
  // and the time of the last activity are saved at once.
  const wasRecording = useRef(false);
  useEffect(() => {
    const stopped = wasRecording.current && !recording;
    wasRecording.current = recording;
    if (!stopped) return;
    const current = useStore.getState().bleScaleWorkoutState;
    if (current === null) return;
    const lastPull = pastPulls.value[pastPulls.value.length - 1];
    setWorkoutState({ ...current, t0Rest: Math.max(current.t0Rest, lastPull?.t1 ?? 0), lastActive: Date.now() });
  }, [recording]);

  useEffect(() => {
    // indirection is necessary, because we can't set Zustand state in `setScaleInput` directly
    if (newDataPoint) {
      // Inserted rather than appended: the array is kept sorted by date, and a point
      // planned for a future day would otherwise sort after today's new one
      updateActivityDataPoint(activityUuid, undefined, {
        ...newDataPoint,
        ...(inputTags.length > 0 ? { tags: inputTags } : {}),
      });
      setNewDataPoint(null);
      // The next pull with the group's next tag, e.g. the other hand
      const alternated = activity.tagGroups.find((g) => g.uuid === activity.special?.alternateGroup);
      if (alternated !== undefined) setInputTags((tags) => nextTagInGroup(tags, alternated));
    }
  }, [newDataPoint]);

  // Pull rectangles are automatically found by a peak detection algorithm.
  // A peak is a maximal continuous time interval with a maximum weight, where all weight measurements are above 0.6 * max weight.
  // For visual feedback, it is important to detect potential peaks before they end.
  const pushDataPoints = (dataPoints: ScaleDataPoint[]) => {
    scaleInput.set((state) => {
      const tLast = dataPoints[dataPoints.length - 1].t;
      if (state.tLast && tLast < state.tLast) {
        console.warn("tLast < state.tLast", tLast - state.tLast);
        return state;
      }

      const dp = weightInLb ? dataPoints.map((dp) => ({ ...dp, w: dp.w * 2.20462 })) : dataPoints;

      let pull: CurrentPull = state.currentPull;

      const wSum = dp.reduce((sum, dp) => sum + dp.w, 0);
      const wCount = dp.length;
      const wMin = Math.min(...dp.map((dp) => dp.w));
      const wMax = Math.max(...dp.map((dp) => dp.w));

      if (wMax * thresholdWeight > pull.wMin) {
        // pull forward t0
        pull.wCount = wCount;
        pull.wSum = wSum;
        pull.wMin = wMin;
        pull.wMax = wMax;
        for (let i = state.dataPoints.length - 1; i >= 0 && state.dataPoints[i].t > pull.t0; i--) {
          pull.wCount++;
          pull.wSum += state.dataPoints[i].w;
          pull.wMin = Math.min(pull.wMin, state.dataPoints[i].w);
          pull.wMax = Math.max(pull.wMax, state.dataPoints[i].w);
          if (state.dataPoints[i].w < wMax * thresholdWeight) {
            pull.t0 = state.dataPoints[i].t;
            pull.active = true;
            break;
          }
        }
      } else if (pull.wCount > 0 && pull.active && wMin < pull.wMax * thresholdWeight) {
        // end the pull
        let t1 = NaN;
        for (let i = 0; i < dp.length; i++) {
          if (dp[i].w < pull.wMax * thresholdWeight) {
            t1 = dp[i].t;
            break;
          }
        }
        const duration = t1 - pull.t0;
        const newPull = {
          t0: pull.t0 + (state.t0 ?? 0),
          t1: t1 + (state.t0 ?? 0),
          wAvg: pull.wSum / pull.wCount,
        };
        if (newPull.wAvg > minPullWeight && duration > minPullDuration) {
          // publish the pull
          // The rest timer runs from this pull's end; the workout state is saved on pausing
          pastPulls.set((pastPulls) => [...pastPulls, newPull].slice(-3));
          setNewDataPoint({
            uuid: Crypto.randomUUID(),
            date: dayToISO(today),
            value: {
              Weight: Math.round(newPull.wAvg * 100) / 100,
              Time: Math.round(duration * 100) / 100,
            },
          });
        }
        pull = { t0: dp[0].t, wSum: 0, wCount: 0, wMax: 0, wMin: 0, active: false };
      }

      pull.wSum += wSum;
      pull.wCount += wCount;
      pull.wMax = Math.max(pull.wMax, wMax);
      pull.wMin = Math.min(pull.wMin, wMin);

      // Kept by time, not count: the device sends more than 80 samples a second, so 800
      // samples fell short of the graph's width and the line's tail showed on screen.
      // A little extra covers the device's clock running ahead of the phone's.
      const tNewest = dp[dp.length - 1].t;
      const newDataPoints = [...state.dataPoints, ...dp].filter((p) => p.t >= tNewest - GRAPH_SECONDS - 5);
      const max = newDataPoints.reduce((max, p) => (p.t >= tNewest - GRAPH_SECONDS ? Math.max(max, p.w) : max), 0);

      // TODO: fix how cutting off data points messes up the current pull
      return {
        t0: state.t0 ?? tx.value,
        tLast: tLast,
        max: max,
        currentPull: pull,
        dataPoints: newDataPoints,
      };
    });
  };

  // Workout times are wall-clock times, which stay right across app restarts
  useFrameCallback((frame) => {
    if (workoutState?.state === "playing") {
      tx.set(Date.now() / 1000 - workoutState.t0);
    }
    // The scale eases to its target: up quickly, so a pull stays on the graph, and down
    // slowly, so it doesn't jump back as soon as the pull scrolls out
    const target = scaleTarget(scaleInput.value.max);
    const current = yMax.value;
    const dt = (frame.timeSincePreviousFrame ?? 16) / 1000;
    const easing = target > current ? 0.08 : 0.5;
    yMax.set(current + (target - current) * Math.min(1, dt / easing));
  });

  const newWorkout = (): BleScaleWorkoutState => ({
    state: "playing",
    t0: Date.now() / 1000,
    t0Rest: 0,
    date: dayToISO(today),
    lastActive: Date.now(),
  });

  const onPlay = () => {
    setWorkoutState(newWorkout());
  };

  const onReset = () => {
    setWorkoutState(null);
    tx.set(0);
    pastPulls.set([]);
    scaleInput.set({
      t0: null,
      tLast: null,
      max: 0,
      dataPoints: [],
      currentPull: { t0: 0, wSum: 0, wCount: 0, wMin: 0, wMax: 0, active: false },
    });
    stopRecording();
  };

  const onRecord = () => {
    scaleInput.set({
      t0: null,
      tLast: null,
      max: 0,
      dataPoints: [],
      currentPull: { t0: 0, wSum: 0, wCount: 0, wMin: 0, wMax: 0, active: false },
    });
    const current = useStore.getState().bleScaleWorkoutState;
    if (current?.state !== "playing") {
      setWorkoutState(newWorkout());
    } else {
      setWorkoutState({ ...current, lastActive: Date.now() });
    }
    startRecording(onDataUpdate);
  };

  // The screen stays on while recording: sleeping would send the app to the background,
  // which pauses the recording
  useEffect(() => {
    if (!recording) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, [recording]);

  const onPause = () => {
    stopRecording();
  };

  // Leaving the screen pauses the recording (going to the background does so too, in
  // the connection itself)
  useFocusEffect(
    React.useCallback(() => {
      return () => stopRecording();
    }, []),
  );

  // A workout left for an hour is over: coming back starts afresh, not at 23498 hours
  const resetIfStale = () => {
    const current = useStore.getState().bleScaleWorkoutState;
    if (current !== null && !useProgressor.getState().recording && isWorkoutStale(current.lastActive, Date.now())) {
      onReset();
    }
  };
  useEffect(() => {
    resetIfStale();
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") resetIfStale();
    });
    return () => subscription.remove();
  }, []);

  const view = useDerivedValue(() => {
    return {
      x: { min: tx.value - GRAPH_SECONDS, max: tx.value },
      y: { min: 0, max: yMax.value },
    };
  });

  // The weight line, and the same line closed down to zero for the soft fill under it
  const linePaths = useDerivedValue(() => {
    const line = Skia.PathBuilder.Make();
    const area = Skia.PathBuilder.Make();
    const points = scaleInput.value.dataPoints;
    const t0 = scaleInput.value.t0 ?? 0;
    const zero = yToCanvas(view.value, viewport.value, 0);
    let firstX = 0;
    let lastX = 0;
    for (let i = 0; i < points.length; i++) {
      const x = xToCanvas(view.value, viewport.value, points[i].t + t0);
      const y = yToCanvas(view.value, viewport.value, points[i].w);
      if (i === 0) {
        line.moveTo(x, y);
        area.moveTo(x, zero);
        area.lineTo(x, y);
        firstX = x;
      } else {
        line.lineTo(x, y);
        area.lineTo(x, y);
      }
      lastX = x;
    }
    if (points.length > 0) area.lineTo(lastX, zero).lineTo(firstX, zero).close();
    return { line: line.detach(), area: area.detach() };
  });
  const linePath = useDerivedValue(() => linePaths.value.line);
  const areaPath = useDerivedValue(() => linePaths.value.area);
  const areaTop = useDerivedValue(() => vec(0, viewport.value.top));
  const areaBottom = useDerivedValue(() => vec(0, viewport.value.bottom));

  const currentWeight = useDerivedValue(() => {
    if (scaleInput.value.dataPoints.length > 0 && recordingState === "recording") {
      const w = scaleInput.value.dataPoints[scaleInput.value.dataPoints.length - 1].w;
      return w.toFixed(w >= 100 ? 1 : 2) + " " + weightUnit.unit;
    } else {
      return "-";
    }
  });

  const pullWeight = useDerivedValue(() => {
    if (pullIndicators.value.pullActive) {
      const w = pullIndicators.value.pullWeight;
      return w.toFixed(w >= 100 ? 1 : 2) + " " + weightUnit.unit;
    } else {
      return "-";
    }
  });

  const totalTime = useDerivedValue(() => renderLongFormValue(Math.floor(tx.value), timeUnit));

  // During a pull, the Rest timer becomes the Pull timer
  const restTime = useDerivedValue(() => {
    if (pullIndicators.value.pullActive) {
      return pullIndicators.value.pullTime.toFixed(1) + " s";
    } else {
      return renderLongFormValue(
        Math.max(
          0,
          Math.floor(
            tx.value - Math.max(pastPulls.value[pastPulls.value.length - 1]?.t1 ?? 0, workoutState?.t0Rest ?? 0),
          ),
        ),
        timeUnit,
      );
    }
  });

  const [pulling, setPulling] = useState(false);
  useAnimatedReaction(
    () => pullIndicators.value.pullActive,
    (active, previous) => {
      if (active !== previous) scheduleOnRN(setPulling, active);
    },
  );

  // Pulls are a faint band over their span, up to their average, with the average as a
  // line: the active one brighter, as it grows; the finished ones fainter
  const pullBand = (x0: number, x1: number, w: number) => {
    "worklet";
    const b = Skia.PathBuilder.Make();
    const top = yToCanvas(view.value, viewport.value, w);
    const zero = yToCanvas(view.value, viewport.value, 0);
    return b.moveTo(x0, zero).lineTo(x0, top).lineTo(x1, top).lineTo(x1, zero).close().detach();
  };
  const pastPullBands = useDerivedValue(() => {
    const b = Skia.PathBuilder.Make();
    for (const pull of pastPulls.value) {
      b.addPath(
        pullBand(
          xToCanvas(view.value, viewport.value, pull.t0),
          xToCanvas(view.value, viewport.value, pull.t1),
          pull.wAvg,
        ),
      );
    }
    return b.detach();
  });
  const pastPullAverages = useDerivedValue(() => {
    const b = Skia.PathBuilder.Make();
    for (const pull of pastPulls.value) {
      const y = yToCanvas(view.value, viewport.value, pull.wAvg);
      b.moveTo(xToCanvas(view.value, viewport.value, pull.t0), y);
      b.lineTo(xToCanvas(view.value, viewport.value, pull.t1), y);
    }
    return b.detach();
  });
  // The active pull is highlighted once it's long enough to be saved; until then it looks
  // like a finished one
  const solid = useDerivedValue(
    () => pullIndicators.value.pullActive && pullIndicators.value.pullTime > minPullDuration,
  );
  const activeBandColor = useDerivedValue(() => (solid.value ? solidBandColor : faintBandColor));
  const activeLineColor = useDerivedValue(() => (solid.value ? solidLineColor : faintLineColor));
  const activeLabelColor = useDerivedValue(() => (solid.value ? solidLineColor : faintLabelColor));
  const activeLineWidth = useDerivedValue(() => (solid.value ? 2.5 : 2));

  const activePullBand = useDerivedValue(() => {
    const p = pullIndicators.value;
    if (!p.pullActive) return Skia.PathBuilder.Make().detach();
    return pullBand(
      xToCanvas(view.value, viewport.value, p.pullT0),
      xToCanvas(view.value, viewport.value, tx.value),
      p.pullWeight,
    );
  });
  const activePullAverage = useDerivedValue(() => {
    const p = pullIndicators.value;
    const b = Skia.PathBuilder.Make();
    if (p.pullActive) {
      const y = yToCanvas(view.value, viewport.value, p.pullWeight);
      b.moveTo(xToCanvas(view.value, viewport.value, p.pullT0), y);
      b.lineTo(xToCanvas(view.value, viewport.value, tx.value), y);
    }
    return b.detach();
  });

  React.useEffect(() => {
    actionSheetRef.current?.show();
  }, [isPortrait]);

  React.useEffect(() => {
    navigation.setOptions({
      headerStyle: { backgroundColor: theme.header },
      headerTintColor: theme.onHeader,
      headerRight: () => <ConnectionButton color={theme.onHeader} onOpenDevices={openConnectionModal} />,
    });
  }, [theme, navigation]);

  const buttonsAndChart = (
    <>
      {/* Control Buttons Section */}
      <View style={styles.buttonRow}>
        <SegmentedButtons
          buttons={[
            workoutState === null
              ? { value: "start", label: "Start", icon: "play", onPress: onPlay }
              : { value: "reset", label: "Reset", icon: "refresh", onPress: onReset },
            recordingState === "stopped"
              ? {
                  value: "record",
                  label: "Record",
                  icon: "record",
                  onPress: onRecord,
                  disabled: !connected,
                }
              : {
                  value: "pause",
                  label: "Pause",
                  icon: "pause",
                  onPress: onPause,
                  disabled: !connected,
                },
            {
              value: "tare",
              label: "Tare",
              icon: "scale-balance",
              onPress: tare,
              disabled: !connected,
            },
          ]}
        />
      </View>

      <View style={{ paddingTop: 8, paddingBottom: 4 }}>
        <TagGroupSelector
          mode="single"
          justifyContent="center"
          groups={activity.tagGroups}
          selected={inputTags}
          onChange={setInputTags}
          palette={palette}
          theme={theme}
        />
      </View>

      {layout !== "compact" && (
        <View style={{ flex: 1, marginRight: 8 }}>
          <SkiaChart
            view={view}
            viewportShared={viewport}
            gridColor={withAlpha(theme.outline, 0.25)}
            baselineColor={theme.outline}
            labelColor={theme.onSurfaceVariant}
            unit={weightUnit.unit}
            threshold={
              threshold > 0
                ? {
                    value: threshold,
                    label: `min ${threshold} ${weightUnit.unit}`,
                    color: withAlpha(theme.onSurfaceVariant, 0.7),
                  }
                : undefined
            }
            timeLabels={[`−${GRAPH_SECONDS} s`, `−${GRAPH_SECONDS / 2} s`, "now"]}
          >
            <Path path={pastPullBands} color={withAlpha(theme.secondary, 0.1)} />
            <Path path={activePullBand} color={activeBandColor} />
            <Path path={areaPath}>
              <LinearGradient
                start={areaTop}
                end={areaBottom}
                colors={[withAlpha(theme.primary, 0.3), withAlpha(theme.primary, 0)]}
              />
            </Path>
            <Path path={linePath} style="stroke" strokeWidth={2} strokeJoin="round" color={theme.primary} />
            <Path path={pastPullAverages} style="stroke" strokeWidth={2} color={withAlpha(theme.secondary, 0.5)} />
            <Path path={activePullAverage} style="stroke" strokeWidth={activeLineWidth} color={activeLineColor} />
            {[0, 1, 2].map((index) => (
              <PullLabel
                key={index}
                pulls={pastPulls}
                index={index}
                view={view}
                viewport={viewport}
                unit={weightUnit.unit}
                color={withAlpha(theme.secondary, 0.8)}
                background={withAlpha(theme.surface, 0.7)}
              />
            ))}
            <ActivePullLabel
              pull={pullIndicators}
              tx={tx}
              view={view}
              viewport={viewport}
              unit={weightUnit.unit}
              color={activeLabelColor}
              background={withAlpha(theme.surface, 0.7)}
            />
          </SkiaChart>
        </View>
      )}
    </>
  );

  const statusDisplay = (
    <View style={styles.measurementRow}>
      <View style={styles.measurementColumn}>
        <Text style={styles.measurementLabel}>Time</Text>
        <CenteredAnimatedText longestText="0:00:00" text={totalTime} font={largeFont} color={theme.onSurface} />
      </View>
      <View style={styles.measurementColumn}>
        <Text style={styles.measurementLabel}>Weight</Text>
        <CenteredAnimatedText longestText="000.00 kg" text={currentWeight} font={largeFont} color={theme.primary} />
      </View>
      <View style={styles.measurementColumn}>
        <Text style={styles.measurementLabel}>{pulling ? "Pull" : "Rest"}</Text>
        <CenteredAnimatedText longestText="00:00" text={restTime} font={largeFont} color={theme.onSurface} />
      </View>
    </View>
  );

  const dataPointList = (
    <FlatList
      data={pastDataPoints}
      ListFooterComponent={() => (
        <View style={{ height: Math.max(0, dimensions.height - 100 - 50 * pastDataPoints.length) }} />
      )}
      keyExtractor={(item, _) => (item.dataPoint === null ? "new" : item.dataPoint.uuid)}
      renderItem={({ item, index }) => {
        if (item.dataPoint === null) {
          const tags = allTags(activity.tagGroups).filter((t: Tag) => inputTags.includes(t.name));
          return (
            <Animated.View entering={FadeIn}>
              {/* One line: the rep to come and its tags, and during a pull its mean weight (its
                  length shows in the Pull timer above) */}
              <DataPointContainer theme={theme} style={{ flex: 1 }} selected={false} enableSwipeToDelete={false}>
                <View style={styles.nextPull}>
                  <Text style={styles.nextPullText}>
                    {!pulling && <Text style={{ color: theme.onSurfaceVariant }}>Next: </Text>}
                    Rep {pastDataPoints.length - index}
                  </Text>
                  {tags.length > 0 && <RenderTags tags={tags} theme={theme} palette={palette} />}
                  <View style={{ flex: 1 }} />
                  {pulling && (
                    <CenteredAnimatedText
                      longestText="000.00 kg"
                      text={pullWeight}
                      font={mediumFont}
                      color={theme.primary}
                    />
                  )}
                </View>
              </DataPointContainer>
            </Animated.View>
          );
        } else {
          return (
            <Animated.View>
              <DataPointCard
                activityUuid={activityUuid}
                i={item.index}
                repNumber={pastDataPoints.length - index}
                navigation={navigation}
                selectModeActive={false}
                isSelected={false}
                toggleSelection={() => {}}
                enableSwipeToDelete={true}
              />
            </Animated.View>
          );
        }
      }}
    />
  );

  if (layout === "compact") {
    return (
      <SafeAreaView key="compact" style={{ paddingTop: 8, flex: 1 }} edges={["left", "right", "bottom"]}>
        <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
        {buttonsAndChart}
        {statusDisplay}
        <View style={{ flex: 1 }}>{dataPointList}</View>
      </SafeAreaView>
    );
  } else if (isPortrait) {
    return (
      <>
        <SafeAreaView key="portrait" style={{ marginTop: 8, height: "70%" }} edges={["left", "right", "bottom"]}>
          <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
          {buttonsAndChart}
          {statusDisplay}
        </SafeAreaView>
        <ActionSheet
          ref={actionSheetRef}
          isModal={false}
          backgroundInteractionEnabled
          snapPoints={[30, 100]}
          gestureEnabled
          headerAlwaysVisible
          closable={false}
          useBottomSafeAreaPadding
          disableDragBeyondMinimumSnapPoint
          safeAreaInsets={insets}
          indicatorStyle={{ backgroundColor: theme.outline }}
          containerStyle={{
            backgroundColor: theme.elevation1,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          }}
        >
          {dataPointList}
        </ActionSheet>
      </>
    );
  } else {
    return (
      <>
        <SafeAreaView
          key="landscape"
          style={{ paddingTop: 8, flexDirection: "row", height: "100%" }}
          edges={["left", "right", "bottom"]}
        >
          <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
          <View style={{ flex: 1, paddingBottom: 4 }}>{buttonsAndChart}</View>
          <View style={{ flex: 1 }}>
            {statusDisplay}
            {dataPointList}
          </View>
        </SafeAreaView>
      </>
    );
  }
};

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      height: "70%",
      marginTop: 8,
    },
    buttonRow: {
      marginHorizontal: 8,
    },
    weightSection: {
      flex: 1,
      // justifyContent: "center",
      alignItems: "center",
      marginTop: 10,
      padding: 20,
    },
    measurementRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      width: "100%",
      marginVertical: 10,
    },
    measurementColumn: {
      alignItems: "center",
      justifyContent: "center",
      flex: 1,
      padding: 5,
      gap: 10,
    },
    nextPull: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 28,
    },
    nextPullText: {
      fontSize: 16,
      color: theme.onSurface,
    },
    measurementLabel: {
      textAlign: "center",
      fontSize: 16,
      color: theme.outline,
    },
  });

// Thin wrapper holding the invariant assertions. Doing the guards here — in a
// component with only one hook, before the inner's ~25 hooks — keeps them out of
// the middle of a hook list (which breaks the Rules of Hooks / React Compiler).
// These branches should never run in normal usage.
const BleScaleInput: React.FC<BleScaleInputProps> = ({ route, navigation }) => {
  const { activityUuid } = route.params;
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);

  if (activity.unit.type !== "multiple") {
    console.error("BleScaleInput: Activity unit type is not multiple");
    navigation.goBack();
    return null;
  }

  const weightUnit = activity.unit.values.find((u) => u.name === "Weight")?.unit;
  const timeUnit = activity.unit.values.find((u) => u.name === "Time")?.unit;

  if (weightUnit === undefined || timeUnit === undefined || weightUnit.type !== "weight" || timeUnit.type !== "time") {
    console.error("BleScaleInput: Weight or time unit is wrong");
    navigation.goBack();
    return null;
  }

  return (
    <BleScaleInputInner
      route={route}
      navigation={navigation}
      activity={activity as BleScaleActivity}
      weightUnit={weightUnit}
      timeUnit={timeUnit}
    />
  );
};

export default withActivityLock(BleScaleInput);
