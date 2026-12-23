import React, { ComponentRef, Fragment, useRef, useState } from "react";
import {
  View,
  Text,
  Platform,
  useWindowDimensions,
  FlatList,
  LayoutChangeEvent,
  LayoutRectangle,
  PixelRatio,
} from "react-native";
import { Canvas, matchFont, Text as SkiaText, vec, Line } from "@shopify/react-native-skia";
import { SubUnit } from "../../Model/StoreTypes";
import { renderShortFormValue } from "../../Model/Unit";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { BoundingBox, cmpMajorTicks, boundingBoxToRange } from "./Common";

const fontFamily = Platform.select({ default: "sans-serif" });

const quartiles = (values: number[]) => {
  const vs = values.filter((v) => v !== null).sort((a, b) => a - b);
  const floatIndex = (i: number) => {
    const f = Math.max(0, Math.min(Math.floor(i), vs.length - 1));
    const c = Math.max(0, Math.min(Math.ceil(i), vs.length - 1));
    const a = i - f;
    return vs[f] * (1 - a) + vs[c] * a;
  };
  const q0 = vs[0];
  const q1 = floatIndex(0.25 * (vs.length - 1));
  const q2 = floatIndex(0.5 * (vs.length - 1));
  const q3 = floatIndex(0.75 * (vs.length - 1));
  const q4 = vs[vs.length - 1];
  return { q0, q1, q2, q3, q4 };
};

const mergeBoundingBoxes = (boxes: BoundingBox[]): BoundingBox => {
  const validBoxes = boxes.filter((b) => b !== null);
  if (validBoxes.length === 0) {
    return null;
  } else {
    // without knowing conversion between domain and pixels, this can be only an upper bound estimate
    return {
      min: Math.min(...validBoxes.map((b) => b.min)),
      max: Math.max(...validBoxes.map((b) => b.max)),
      padMin: Math.max(...validBoxes.map((b) => b.padMin)),
      padMax: Math.max(...validBoxes.map((b) => b.padMax)),
    };
  }
};

export const barBoundingBox = (value: number | null, fontScale: number): BoundingBox => {
  if (value === null) {
    return null;
  } else {
    return {
      min: Math.min(0, value),
      max: Math.max(0, value),
      padMin: value < 0 ? 15 * fontScale : 0,
      padMax: value > 0 ? 15 * fontScale : 0,
    };
  }
};

export type ViewDimensions = {
  width: number;
  height: number;
  yToPx: (y: number) => number;
};

type FlatListChartData = {
  height: number;
  unit: SubUnit;
  gridLineColor: string;
  // The chart itself only needs an identity per item; everything it draws comes from the
  // callbacks below. `day` is the bin's first day, whose day number is that identity.
  items: { day: { value: number }; values: number[]; nDays: number; dayIndex?: number }[];
  renderItem: (params: { item: any; index: number; view: ViewDimensions }) => React.ReactNode;
  itemBoundingBox: (item: any, itemWidthPx: number) => BoundingBox;
  itemLabel: (item: any) => string;
  setSelectedRange?: (range: { min: number; max: number } | null) => void;
  // The selected bars, whose dates show in `highlightColor`
  selectedRange?: { min: number; max: number } | null;
  highlightColor?: string;
};

const XAxisLabel = React.memo(
  ({
    label,
    binWidth,
    viewportHeight,
    xAxisHeight,
    gridLineColor,
    highlighted,
  }: {
    label: string;
    binWidth: number;
    viewportHeight: number;
    xAxisHeight: number;
    gridLineColor: string;
    highlighted?: string;
  }) => (
    <View
      style={{
        position: "absolute",
        top: viewportHeight,
        width: binWidth,
        height: xAxisHeight,
        alignItems: "center",
        paddingTop: 4,
      }}
    >
      <Text
        style={{
          textAlign: "center",
          fontSize: 10,
          color: highlighted ?? gridLineColor,
          fontWeight: highlighted === undefined ? "400" : "500",
        }}
      >
        {label}
      </Text>
    </View>
  ),
);

const FlatListChart = ({
  height,
  unit,
  gridLineColor,
  items,
  renderItem,
  itemBoundingBox,
  itemLabel,
  setSelectedRange,
  selectedRange,
  highlightColor,
}: FlatListChartData) => {
  const [hasMeasuredLayoutSize, setHasMeasuredLayoutSize] = useState(false);
  const [size, setSize] = useState<LayoutRectangle | null>(null);
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const windowDimensions = useWindowDimensions();
  const font = matchFont({ fontFamily: fontFamily, fontSize: 10 * windowDimensions.fontScale });
  const width = size?.width ?? 0;

  const topViewportPadding = 5;
  const xAxisHeight = 30 * windowDimensions.fontScale;
  const viewportHeight = height - xAxisHeight - topViewportPadding;
  const targetBinWidth = 20 * windowDimensions.fontScale;

  const boundingBox = mergeBoundingBoxes(items.map((item) => itemBoundingBox(item, targetBinWidth)));
  const yRange = boundingBoxToRange(viewportHeight, boundingBox);
  const majorTicks = cmpMajorTicks(unit, yRange, 10);
  const majorTickLabels = majorTicks.map((tick) => renderShortFormValue(tick, unit));
  const maxTickLabelWidth = Math.max(...majorTickLabels.map((label) => font.measureText(label).width));

  const yLabelPadding = 5;
  // Whole pixels, for the plot's left edge and each bar's cell: a cell's background (a
  // selection's band) otherwise lands half a pixel off its neighbor's, overlapping on one
  // side and leaving a hairline gap on the other
  const pixel = 1 / PixelRatio.get();
  const yAxisWidth = Math.ceil((maxTickLabelWidth + yLabelPadding) / pixel) * pixel;
  const viewportWidth = (size?.width ?? 0) - yAxisWidth;
  // make viewportWidth a multiple of binWidth
  const binWidth = Math.floor(viewportWidth / Math.round(viewportWidth / targetBinWidth) / pixel) * pixel;

  // Memoized by the React Compiler (manual memoization here kept it from this component)
  const yMin = yRange.min;
  const yMax = yRange.max;
  const yToPx = (y: number) => viewportHeight - ((y - yMin) * viewportHeight) / (yMax - yMin);
  const itemViewDimensions = { width: binWidth, height: viewportHeight, yToPx };
  const cellStyle = { top: topViewportPadding, width: binWidth, height: viewportHeight };

  const onLayout = React.useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    setHasMeasuredLayoutSize(true);
    setSize(layout);
  }, []);

  const scrollX = useSharedValue(0);
  const selectedRangeShared = useSharedValue<{ p0: number; p1: number } | null>(null);
  // A selection cleared from outside (its box's close button, another graph's selection)
  // clears here too, so the next tap starts afresh
  React.useEffect(() => {
    if (selectedRange === null) selectedRangeShared.set(null);
  }, [selectedRange]);
  const getIndex = (num: number) => {
    "worklet";
    return Math.min(items.length - 1, Math.max(0, Math.floor((viewportWidth - num + scrollX.value) / binWidth)));
  };
  const panGesture = Gesture.Pan()
    .activateAfterLongPress(300)
    .onStart((event) => {
      selectedRangeShared.set({ p0: getIndex(event.x), p1: getIndex(event.x) });
    })
    .onUpdate((event) => {
      selectedRangeShared.set({ p0: selectedRangeShared.value?.p0 ?? getIndex(event.x), p1: getIndex(event.x) });
    });
  const tapGesture = Gesture.Tap().onEnd((event) => {
    const tapIndex = getIndex(event.x);
    const range = selectedRangeShared.value;
    if (range !== null && (range.p0 !== range.p1 || range.p1 === tapIndex)) {
      selectedRangeShared.set(null);
    } else {
      selectedRangeShared.set({ p0: tapIndex, p1: tapIndex });
    }
  });
  const gesture = Gesture.Race(panGesture, tapGesture);

  useAnimatedReaction(
    () => {
      return selectedRangeShared.value;
    },
    (currentValue, previousValue) => {
      if (setSelectedRange) {
        const changed =
          currentValue === null || previousValue == null
            ? currentValue !== (previousValue ?? null)
            : currentValue.p0 !== previousValue.p0 || currentValue.p1 !== previousValue.p1;
        if (changed) {
          if (!currentValue || items.length === 0) {
            scheduleOnRN(setSelectedRange, null);
          } else {
            scheduleOnRN(setSelectedRange, {
              min: Math.min(currentValue.p0, currentValue.p1),
              max: Math.max(currentValue.p0, currentValue.p1),
            });
          }
        }
      }
    },
  );

  return (
    <View
      key="root"
      ref={rootRef}
      style={{ height, flex: 1, position: "relative", overflow: "hidden" }}
      onLayout={onLayout}
    >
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
            {majorTicks.map((tick, index) => {
              const tickBox = font.measureText(majorTickLabels[index]);
              return (
                <Fragment key={tick.toString()}>
                  <Line
                    p1={vec(yAxisWidth, yToPx(tick) + topViewportPadding)}
                    p2={vec(width, yToPx(tick) + topViewportPadding)}
                    color={gridLineColor}
                    strokeWidth={0}
                    opacity={0.5}
                  />
                  <SkiaText
                    x={yAxisWidth - tickBox.width - yLabelPadding}
                    y={yToPx(tick) + tickBox.height * 0.4 + topViewportPadding}
                    color={gridLineColor}
                    font={font}
                    text={majorTickLabels[index]}
                  />
                </Fragment>
              );
            })}
          </Canvas>
          <GestureDetector gesture={gesture}>
            <View
              style={{
                position: "absolute",
                left: yAxisWidth,
                top: 0,
                width: viewportWidth,
                height: height,
              }}
            >
              <FlatList
                key="flashlist"
                data={items}
                // estimatedItemSize={binWidth}
                onScroll={(event) => {
                  scrollX.set(event.nativeEvent.contentOffset.x);
                }}
                renderItem={({ item, index }) => (
                  <View style={cellStyle}>
                    {renderItem({ item, index, view: itemViewDimensions })}
                    <XAxisLabel
                      label={itemLabel(item)}
                      binWidth={binWidth}
                      viewportHeight={viewportHeight}
                      xAxisHeight={xAxisHeight}
                      gridLineColor={gridLineColor}
                      highlighted={
                        selectedRange && index >= selectedRange.min && index <= selectedRange.max
                          ? highlightColor
                          : undefined
                      }
                    />
                  </View>
                )}
                keyExtractor={(item) => `${item.day.value.toString()}-${item.dayIndex?.toString() ?? ""}`}
                inverted={true}
                horizontal={true}
              />
            </View>
          </GestureDetector>
        </>
      )}
    </View>
  );
};

// A rounded rectangle from y0 to y1 (in either order), as a plain view: the chart has a cell
// per bin, and plain views draw reliably however many cells are created at once, which
// separate Skia canvases, one per cell, did not
const rect = (x: number, y0: number, y1: number, width: number) => ({
  position: "absolute" as const,
  left: x,
  top: Math.min(y0, y1),
  width,
  height: Math.abs(y1 - y0),
});

export const BarChart = ({
  view,
  value,
  unit,
  color,
  fontScale,
  opacity = 1,
  segments,
  labelColor = color,
}: {
  view: ViewDimensions;
  value: number | null;
  unit: any;
  color: string;
  fontScale: number;
  opacity?: number;
  // The bar split into stacked parts, from zero outward, which add up to `value`
  segments?: { share: number; color: string }[];
  // The total's color, when the bar's own color doesn't stand for it
  labelColor?: string;
}) => {
  if (value === null) {
    return null;
  }
  const barWidth = view.width * 0.6;
  const belowZero = value < 0;
  const labelOffset = belowZero ? 0 : 13 * fontScale;
  const radius = barWidth / 3;
  const zeroPx = view.yToPx(0);
  const valuePx = view.yToPx(value);
  const bar = rect((view.width - barWidth) / 2, zeroPx, valuePx, barWidth);
  const parts = segments !== undefined && segments.length > 0 ? segments : null;

  // Each part reaches from zero to where it ends, and the inner ones are drawn over the
  // outer: separate parts meeting at fractional pixels showed hairline gaps between them.
  // The bar rounds the outer end
  const partViews = parts
    ?.map((segment, i) => {
      const to = parts.slice(0, i + 1).reduce((sum, part) => sum + part.share, 0) * value;
      const part = rect(0, zeroPx - bar.top, view.yToPx(to) - bar.top, barWidth);
      return <View key={i} style={[part, { backgroundColor: segment.color }]} />;
    })
    .reverse();

  return (
    <Fragment key="data view">
      <View key="value text" style={{ top: valuePx - labelOffset, alignItems: "center", opacity }}>
        <Text style={{ fontSize: 9, color: labelColor }} numberOfLines={1} adjustsFontSizeToFit>
          {renderShortFormValue(value, unit)}
        </Text>
      </View>
      <View
        key="bar"
        style={[
          bar,
          {
            opacity,
            overflow: "hidden",
            backgroundColor: parts === null ? color : "transparent",
            borderTopLeftRadius: belowZero ? 0 : radius,
            borderTopRightRadius: belowZero ? 0 : radius,
            borderBottomLeftRadius: belowZero ? radius : 0,
            borderBottomRightRadius: belowZero ? radius : 0,
          },
        ]}
      >
        {partViews}
      </View>
    </Fragment>
  );
};

export const BoxChart = ({
  view,
  values,
  color,
  surfaceColor,
  opacity = 1,
}: {
  view: ViewDimensions;
  values: number[];
  color: string;
  surfaceColor: string;
  opacity?: number;
}) => {
  const barWidth = view.width * 0.5;
  const xmid = view.width / 2;

  if (values.length === 0) {
    return null;
  }
  const { q0, q1, q2, q3, q4 } = quartiles(values);
  const w = barWidth / 2;
  const ws = w * 0.4;
  const wcircle = w * 0.5;

  const q0px = view.yToPx(q0);
  const q2px = view.yToPx(q2);
  const q1px = Math.max(view.yToPx(q1), q2px + w);
  const q3px = Math.min(view.yToPx(q3), q2px - w);
  const q4px = view.yToPx(q4);

  return (
    // Fading the group as one layer, rather than each shape, keeps the median dot punched
    // out of the box instead of blending with it
    <View key="bar" style={{ position: "absolute", ...view, opacity }} needsOffscreenAlphaCompositing={opacity < 1}>
      <View style={[rect(xmid - w, q1px, q3px, 2 * w), { backgroundColor: color, borderRadius: w }]} />
      <View style={[rect(xmid - ws, q0px, q4px, 2 * ws), { backgroundColor: color, borderRadius: ws }]} />
      <View
        style={[
          rect(xmid - wcircle, q2px - wcircle, q2px + wcircle, 2 * wcircle),
          { backgroundColor: surfaceColor, borderRadius: wcircle },
        ]}
      />
    </View>
  );
};

export default FlatListChart;
