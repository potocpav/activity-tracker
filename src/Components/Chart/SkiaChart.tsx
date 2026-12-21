import React, { ComponentRef, Fragment, useRef, useState, useEffect } from "react";
import { View, Platform, useWindowDimensions, LayoutChangeEvent, LayoutRectangle } from "react-native";
import {
  Canvas,
  matchFont,
  Text as SkiaText,
  vec,
  Line,
  Skia,
  Path,
  rect,
  Group,
  SkFont,
} from "@shopify/react-native-skia";
import { SubUnit } from "../../Model/StoreTypes";
import { renderShortFormValue } from "../../Model/Unit";
import { useAnimatedReaction, useDerivedValue, useSharedValue, SharedValue } from "react-native-reanimated";
import { cmpMajorTicks } from "./Common";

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

type SkiaChartData = {
  gridLineColor: string;
  view: SharedValue<Rect>;
  viewportShared: SharedValue<Viewport>;
  children?: React.ReactNode;
};

type Ticks = { values: number[]; labels: string[] };

type TickProps = {
  axis: "x" | "y";
  ticks: SharedValue<Ticks>;
  index: number;
  view: SharedValue<Rect>;
  viewport: Viewport;
  color: string;
  xLabelPadding: number;
  yLabelPadding: number;
};

/** Where tick `index` sits on the canvas, NaN while there is no such tick */
const useTickPosition = ({ axis, ticks, index, view, viewport }: TickProps) =>
  useDerivedValue(() => {
    const value = ticks.value.values[index] ?? NaN;
    return axis === "x" ? xToCanvas(view.value, viewport, value) : yToCanvas(view.value, viewport, value);
  });

/** One grid line. A component per tick, so that each has its own hooks. */
const TickLine = (props: TickProps & { clip: ReturnType<typeof rect> }) => {
  const { axis, viewport } = props;
  const position = useTickPosition(props);
  const p1 = useDerivedValue(() =>
    axis === "x" ? vec(position.value, viewport.top) : vec(viewport.left, position.value),
  );
  const p2 = useDerivedValue(() =>
    axis === "x" ? vec(position.value, viewport.bottom) : vec(viewport.right, position.value),
  );
  return <Line clip={props.clip} p1={p1} p2={p2} color={props.color} strokeWidth={0} opacity={0.5} />;
};

/** One tick's label */
const TickLabel = (props: TickProps & { font: SkFont }) => {
  const { axis, ticks, index, viewport, xLabelPadding, yLabelPadding } = props;
  const position = useTickPosition(props);
  const x = useDerivedValue(() => (axis === "x" ? position.value - 5 : viewport.left - 15 - yLabelPadding));
  const y = useDerivedValue(() => (axis === "x" ? viewport.bottom + xLabelPadding + 7 : position.value + 3));
  const text = useDerivedValue(() => ticks.value.labels[index] ?? "");
  return <SkiaText x={x} y={y} color={props.color} font={props.font} text={text} />;
};

const SkiaChart = ({ gridLineColor, view, viewportShared, children }: SkiaChartData) => {
  const [hasMeasuredLayoutSize, setHasMeasuredLayoutSize] = useState(false);
  const [size, setSize] = useState<LayoutRectangle | null>(null);
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const windowDimensions = useWindowDimensions();
  const font = matchFont({ fontFamily: fontFamily, fontSize: 10 * windowDimensions.fontScale });

  const xLabelPadding = 4;
  const yLabelPadding = 5;
  const xNumTicks = 10;
  const yNumTicks = 10;

  const viewport: Viewport = (() => {
    const topViewportPadding = 5;
    const xAxisHeight = font.measureText("0:0").height + xLabelPadding;
    const viewportHeight = (size?.height ?? 0) - xAxisHeight - topViewportPadding;

    const maxTickLabelWidth = font.measureText("000.0").width;
    const yAxisWidth = maxTickLabelWidth + yLabelPadding;
    const viewportWidth = (size?.width ?? 0) - yAxisWidth;

    return {
      left: yAxisWidth,
      right: yAxisWidth + viewportWidth,
      top: topViewportPadding,
      bottom: topViewportPadding + viewportHeight,
    };
  })();

  useEffect(() => {
    viewportShared.set(viewport);
  }, [viewport]);

  const viewportClip = rect(
    viewport.left,
    viewport.top,
    viewport.right - viewport.left,
    viewport.bottom - viewport.top,
  );

  // Tick values and labels; each tick's line and label follow the view in their own component
  const xTicks = useSharedValue<Ticks>({ values: [], labels: [] });
  const yTicks = useSharedValue<Ticks>({ values: [], labels: [] });

  useAnimatedReaction(
    () => {
      return {
        view: view.value,
      };
    },
    (value, oldValue) => {
      if (Math.floor(value.view.x.max) !== Math.floor(oldValue?.view.x.max ?? NaN)) {
        const unitX: SubUnit = { type: "time", unit: "seconds" };
        const xTicks_ = cmpMajorTicks(unitX, value.view.x, xNumTicks);
        const xTickLabels = xTicks_.map((tick) => renderShortFormValue(tick, unitX));
        xTicks.set({ values: xTicks_, labels: xTickLabels });
      }
    },
  );

  useAnimatedReaction(
    () => {
      return {
        view: view.value,
      };
    },
    (value, oldValue) => {
      if (Math.floor(value.view.y.max) !== Math.floor(oldValue?.view.y.max ?? 0)) {
        const unitY: SubUnit = { type: "weight", unit: "kg" };
        const yTicks_ = cmpMajorTicks(unitY, { min: value.view.y.min, max: value.view.y.max + 2 }, yNumTicks);
        const yTickLabels = yTicks_.map((tick) => renderShortFormValue(tick, unitY));
        yTicks.set({ values: yTicks_, labels: yTickLabels });
      }
    },
  );

  const onLayout = React.useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    setHasMeasuredLayoutSize(true);
    setSize(layout);
  }, []);

  const w = 1;
  const framePath = Skia.PathBuilder.Make()
    .moveTo(viewport.left + w / 2, viewport.top + w / 2)
    .lineTo(viewport.right - w / 2, viewport.top + w / 2)
    .lineTo(viewport.right - w / 2, viewport.bottom - w / 2)
    .lineTo(viewport.left + w / 2, viewport.bottom - w / 2)
    .close()
    .detach();

  const tickIndices = (n: number) => [...Array(n * 2).keys()];
  const tickProps = { view, viewport, color: gridLineColor, xLabelPadding, yLabelPadding };

  return (
    <View key="root" ref={rootRef} style={{ flex: 1, position: "relative", overflow: "hidden" }} onLayout={onLayout}>
      {hasMeasuredLayoutSize && (
        <>
          <Canvas
            key="grid"
            style={{
              position: "absolute",
              width: size?.width,
              height: size?.height,
            }}
          >
            <Path
              key="frame"
              style="stroke"
              strokeJoin="round"
              strokeWidth={w}
              path={framePath}
              color={gridLineColor}
            />

            <Group clip={viewportClip}>
              {tickIndices(xNumTicks).map((index) => (
                <TickLine key={`x-${index}`} axis="x" ticks={xTicks} index={index} clip={viewportClip} {...tickProps} />
              ))}
              {tickIndices(yNumTicks).map((index) => (
                <TickLine key={`y-${index}`} axis="y" ticks={yTicks} index={index} clip={viewportClip} {...tickProps} />
              ))}
            </Group>
            <Fragment>
              {tickIndices(xNumTicks).map((index) => (
                <TickLabel key={`x-${index}-text`} axis="x" ticks={xTicks} index={index} font={font} {...tickProps} />
              ))}
              {tickIndices(yNumTicks).map((index) => (
                <TickLabel key={`y-${index}-text`} axis="y" ticks={yTicks} index={index} font={font} {...tickProps} />
              ))}
            </Fragment>
            <Group clip={viewportClip}>{children}</Group>
          </Canvas>
          <View
            style={{
              position: "absolute",
              left: viewport.left,
              top: viewport.top,
              width: viewport.right - viewport.left,
              height: viewport.bottom - viewport.top,
            }}
          ></View>
        </>
      )}
    </View>
  );
};

export default SkiaChart;
