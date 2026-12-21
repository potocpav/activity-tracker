import React, { useState, useEffect } from "react";
import { View, Platform, useWindowDimensions, LayoutChangeEvent, LayoutRectangle } from "react-native";
import {
  Canvas,
  matchFont,
  Text as SkiaText,
  vec,
  Line,
  rect,
  Group,
  SkFont,
  DashPathEffect,
} from "@shopify/react-native-skia";
import { useAnimatedReaction, useDerivedValue, useSharedValue, SharedValue } from "react-native-reanimated";

const fontFamily = Platform.select({ default: "sans-serif" });

export type Rect = {
  x: { min: number; max: number };
  y: { min: number; max: number };
};

export type Viewport = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export const xToCanvas = (view: Rect, viewport: Viewport, x: number) => {
  "worklet";
  return ((x - view.x.min) * (viewport.right - viewport.left)) / (view.x.max - view.x.min) + viewport.left;
};

export const yToCanvas = (view: Rect, viewport: Viewport, y: number) => {
  "worklet";
  return viewport.bottom - ((y - view.y.min) * (viewport.bottom - viewport.top)) / (view.y.max - view.y.min);
};

// Gridline slots: one component each, shown or hidden as the steps need
const MAX_GRIDLINES = 8;

/**
 * Round steps for about `count` gridlines from 0 to `max`: 1, 2 or 5 times a power of
 * ten, so that 0.8 kg gets 0.2 steps and 90 kg gets 20 steps alike
 */
export const niceSteps = (max: number, count: number): number[] => {
  "worklet";
  if (!(max > 0)) return [0];
  const raw = max / count;
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const fraction = raw / power;
  const step = (fraction < 1.5 ? 1 : fraction < 3.5 ? 2 : fraction < 7.5 ? 5 : 10) * power;
  const steps: number[] = [];
  for (let i = 0; i * step <= max * (1 + 1e-9) && i < MAX_GRIDLINES; i++) steps.push(i * step);
  return steps;
};

/** A gridline's value as text, with as many decimals as its step needs */
const stepLabel = (value: number, step: number) => {
  "worklet";
  const decimals = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
  return value.toFixed(decimals);
};

type Ticks = { values: number[]; labels: string[] };

type GridProps = {
  ticks: SharedValue<Ticks>;
  index: number;
  view: SharedValue<Rect>;
  viewport: Viewport;
};

const useGridY = ({ ticks, index, view, viewport }: GridProps) =>
  useDerivedValue(() => yToCanvas(view.value, viewport, ticks.value.values[index] ?? NaN));

/** One horizontal gridline; the one at 0 is the solid baseline */
const GridLine = (props: GridProps & { color: string; baselineColor: string }) => {
  const { viewport, index } = props;
  const y = useGridY(props);
  const p1 = useDerivedValue(() => vec(viewport.left, y.value));
  const p2 = useDerivedValue(() => vec(viewport.right, y.value));
  return (
    <Line p1={p1} p2={p2} color={index === 0 ? props.baselineColor : props.color} strokeWidth={index === 0 ? 1.5 : 1} />
  );
};

/** A gridline's value, just inside the plot at its left end, above the line */
const GridLabel = (props: GridProps & { color: string; font: SkFont }) => {
  const { viewport, ticks, index } = props;
  const y = useGridY(props);
  const labelY = useDerivedValue(() => y.value - 3);
  const text = useDerivedValue(() => (index === 0 ? "" : (ticks.value.labels[index] ?? "")));
  return <SkiaText x={viewport.left + 4} y={labelY} text={text} font={props.font} color={props.color} />;
};

type SkiaChartData = {
  view: SharedValue<Rect>;
  viewportShared: SharedValue<Viewport>;
  // Gridlines, the baseline, and the labels
  gridColor: string;
  baselineColor: string;
  labelColor: string;
  // Shown once, on the top gridline's label
  unit: string;
  // A dashed line at this value, labelled, e.g. the minimum weight of a pull
  threshold?: { value: number; label: string; color: string };
  // The time labels under the graph, left to right
  timeLabels: [string, string, string];
  children?: React.ReactNode;
};

/**
 * A live chart: a baseline at 0, a few faint horizontal gridlines at round steps with
 * their values inside the plot, an optional threshold line, and time labels below.
 */
const SkiaChart = ({
  view,
  viewportShared,
  gridColor,
  baselineColor,
  labelColor,
  unit,
  threshold,
  timeLabels,
  children,
}: SkiaChartData) => {
  const [size, setSize] = useState<LayoutRectangle | null>(null);
  const windowDimensions = useWindowDimensions();
  const font = matchFont({ fontFamily: fontFamily, fontSize: 10 * windowDimensions.fontScale });

  const textHeight = font.measureText("0").height;
  const viewport: Viewport = {
    left: 0,
    right: size?.width ?? 0,
    // Room above for the top gridline's label, below for the time labels
    top: textHeight + 4,
    bottom: (size?.height ?? 0) - textHeight - 6,
  };

  useEffect(() => {
    viewportShared.set(viewport);
  }, [viewport.right, viewport.bottom, viewport.top]);

  const clip = rect(viewport.left, viewport.top, viewport.right - viewport.left, viewport.bottom - viewport.top);

  // Gridline values and labels, recomputed as the scale changes
  const ticks = useSharedValue<Ticks>({ values: [], labels: [] });
  useAnimatedReaction(
    () => view.value.y.max,
    (max) => {
      const values = niceSteps(max, 4);
      const step = values[1] ?? 1;
      const last = values.length - 1;
      ticks.set({
        values,
        labels: values.map((v, i) => stepLabel(v, step) + (i === last ? ` ${unit}` : "")),
      });
    },
  );

  const thresholdValue = threshold?.value ?? NaN;
  const thresholdY = useDerivedValue(() => yToCanvas(view.value, viewportShared.value, thresholdValue));
  const thresholdP1 = useDerivedValue(() => vec(viewport.left, thresholdY.value));
  const thresholdP2 = useDerivedValue(() => vec(viewport.right, thresholdY.value));
  const thresholdLabelY = useDerivedValue(() => thresholdY.value - 3);
  const thresholdLabelX = threshold === undefined ? 0 : viewport.right - 4 - font.measureText(threshold.label).width;

  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => setSize(layout);

  const slots = [...Array(MAX_GRIDLINES).keys()];
  const timeY = (size?.height ?? 0) - 3;
  const timeWidths = timeLabels.map((label) => font.measureText(label).width);

  return (
    <View style={{ flex: 1, overflow: "hidden" }} onLayout={onLayout}>
      {size !== null && (
        <Canvas style={{ width: size.width, height: size.height }}>
          {slots.map((index) => (
            <GridLine
              key={`line-${index}`}
              ticks={ticks}
              index={index}
              view={view}
              viewport={viewport}
              color={gridColor}
              baselineColor={baselineColor}
            />
          ))}
          {threshold !== undefined && (
            <>
              <Line p1={thresholdP1} p2={thresholdP2} color={threshold.color} strokeWidth={1}>
                <DashPathEffect intervals={[6, 4]} />
              </Line>
              <SkiaText
                x={thresholdLabelX}
                y={thresholdLabelY}
                text={threshold.label}
                font={font}
                color={threshold.color}
              />
            </>
          )}
          <Group clip={clip}>{children}</Group>
          {slots.map((index) => (
            <GridLabel
              key={`label-${index}`}
              ticks={ticks}
              index={index}
              view={view}
              viewport={viewport}
              color={labelColor}
              font={font}
            />
          ))}
          <SkiaText x={viewport.left} y={timeY} text={timeLabels[0]} font={font} color={labelColor} />
          <SkiaText
            x={(viewport.left + viewport.right) / 2 - timeWidths[1] / 2}
            y={timeY}
            text={timeLabels[1]}
            font={font}
            color={labelColor}
          />
          <SkiaText x={viewport.right - timeWidths[2]} y={timeY} text={timeLabels[2]} font={font} color={labelColor} />
        </Canvas>
      )}
    </View>
  );
};

export default SkiaChart;
