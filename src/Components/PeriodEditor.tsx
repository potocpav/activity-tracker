import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector, Pressable, usePanGesture } from "react-native-gesture-handler";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StatPeriod, WeekStart } from "../Model/StoreTypes";
import { Theme } from "../Model/Theme";
import * as D from "../Model/Date";
import {
  AbsolutePeriod,
  PeriodEnd,
  UnitPeriod,
  changeUnit,
  dateRangeLabel,
  dragSteps,
  resetEnd,
  dropEnd,
  isUnitPeriod,
  periodEnds,
  periodInterval,
  relativeLabel,
  setEndDay,
  stepBoth,
  stepEnd,
  switchMode,
  unitLabel,
} from "../Model/Period";
import { RadioButton } from "./Element";
import SmallDialog from "./SmallDialog";

type Mode = "all" | "absolute" | "relative";

const UNITS: { key: D.PeriodUnit; label: string }[] = [
  { key: "day", label: "Day" },
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
  { key: "quarter", label: "Quarter" },
  { key: "year", label: "Year" },
];

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A row of joined buttons, one of them selected */
const Segments = <K extends string>({
  options,
  selected,
  onSelect,
  theme,
}: {
  options: { key: K; label: string }[];
  selected: K;
  onSelect: (key: K) => void;
  theme: Theme;
  // The mode row stands out; the unit row under it is quieter
}) => (
  <View style={[styles.segments, { borderColor: theme.outlineVariant }]}>
    {options.map((option, i) => {
      const isSelected = option.key === selected;
      return (
        <Pressable
          key={option.key}
          onPress={() => onSelect(option.key)}
          accessibilityRole="button"
          accessibilityState={{ selected: isSelected }}
          android_ripple={{ foreground: true, color: theme.elevation3 }}
          style={[
            styles.segment,
            {
              height: 34,
              borderLeftWidth: i === 0 ? 0 : 1,
              borderColor: theme.outlineVariant,
              backgroundColor: isSelected ? theme.elevation3 : theme.surface,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={{
              fontSize: 13,
              fontWeight: "400",
              color: isSelected ? theme.onSurface : theme.onSurfaceVariant,
            }}
          >
            {option.label}
          </Text>
        </Pressable>
      );
    })}
  </View>
);

const ArrowButton = ({
  icon,
  label,
  onPress,
  theme,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  theme: Theme;
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    android_ripple={{ foreground: true, color: theme.elevation3, borderless: true }}
    style={styles.arrow}
  >
    <MaterialCommunityIcons name={icon as any} size={24} color={theme.primary} />
  </Pressable>
);

/**
 * One end of the period: ‹ text ›. Dragging sideways over it steps it too, faster the
 * quicker the drag; dragging right goes back in time.
 */
const Stepper = ({
  label,
  text,
  onStep,
  onDragStep,
  onDragEnd,
  onReset,
  onPressText,
  theme,
}: {
  label: string | null;
  text: string;
  onStep: (n: number) => void;
  // While dragging, steps only show; the period changes when the finger lifts
  onDragStep: (n: number) => void;
  onDragEnd: () => void;
  // Back to today, this week, …; null when already there
  onReset: (() => void) | null;
  onPressText: (() => void) | null;
  theme: Theme;
}) => {
  const lastX = React.useRef(0);
  const carry = React.useRef(0);
  // The gesture keeps the callbacks it was made with; this one always steps the latest period
  // The gesture calls the latest handlers; they're updated after render, not during it
  const onStepRef = React.useRef(onDragStep);
  const onEndRef = React.useRef(onDragEnd);
  React.useLayoutEffect(() => {
    onStepRef.current = onDragStep;
    onEndRef.current = onDragEnd;
  });
  const onDragStart = (x: number) => {
    lastX.current = x;
    carry.current = 0;
  };
  const onDragMove = (x: number, speed: number) => {
    const result = dragSteps(carry.current, x - lastX.current, speed);
    lastX.current = x;
    carry.current = result.carry;
    if (result.steps !== 0) onStepRef.current(result.steps);
  };
  const drag = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-10, 10],
    failOffsetY: [-12, 12],
    onActivate: (e) => onDragStart(e.translationX),
    onUpdate: (e) => onDragMove(e.translationX, e.velocityX),
    onFinalize: () => onEndRef.current(),
  });

  const textView = (
    <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 17, fontWeight: "500", color: theme.onSurface }}>
      {text}
    </Text>
  );
  return (
    <View>
      {label !== null && <Text style={{ fontSize: 14, color: theme.onSurfaceVariant, paddingLeft: 4 }}>{label}</Text>}
      <GestureDetector gesture={drag}>
        <View style={styles.stepperRow}>
          <ArrowButton icon="chevron-left" label="Earlier" onPress={() => onStep(-1)} theme={theme} />
          {onPressText === null ? (
            <View style={styles.stepperText}>{textView}</View>
          ) : (
            <Pressable
              onPress={onPressText}
              accessibilityRole="button"
              android_ripple={{ foreground: true, color: theme.elevation3 }}
              style={[styles.stepperText, styles.stepperTextButton, { borderColor: theme.outlineVariant }]}
            >
              <MaterialCommunityIcons name="calendar-blank-outline" size={16} color={theme.onSurfaceVariant} />
              {textView}
            </Pressable>
          )}
          <ArrowButton icon="chevron-right" label="Later" onPress={() => onStep(1)} theme={theme} />
          <Pressable
            onPress={onReset ?? undefined}
            disabled={onReset === null}
            accessibilityRole="button"
            accessibilityLabel="Reset to today"
            accessibilityState={{ disabled: onReset === null }}
            android_ripple={{ color: theme.elevation3, borderless: true }}
            style={styles.reset}
          >
            <MaterialCommunityIcons
              name="refresh"
              size={22}
              color={onReset === null ? theme.onSurfaceDisabled : theme.onSurfaceVariant}
            />
          </Pressable>
        </View>
      </GestureDetector>
    </View>
  );
};

/** Picks a month or a quarter: the year on top, its months or quarters below */
const UnitGridDialog = ({
  visible,
  unit,
  initial,
  onPick,
  onDismiss,
  theme,
}: {
  visible: boolean;
  unit: "month" | "quarter";
  initial: D.Day;
  onPick: (day: D.Day) => void;
  onDismiss: () => void;
  theme: Theme;
}) => {
  const initialParts = D.dayParts(initial)!;
  const [year, setYear] = React.useState(initialParts.year);
  React.useEffect(() => {
    if (visible) setYear(initialParts.year);
  }, [visible, initialParts.year]);
  const cells =
    unit === "month"
      ? MONTH_NAMES.map((name, i) => ({ label: name, month: i + 1 }))
      : [1, 2, 3, 4].map((q) => ({ label: `Q${q}`, month: (q - 1) * 3 + 1 }));
  const isInitial = (month: number) =>
    year === initialParts.year &&
    (unit === "month"
      ? month === initialParts.month
      : Math.floor((month - 1) / 3) === Math.floor((initialParts.month - 1) / 3));
  return (
    <SmallDialog visible={visible} onDismiss={onDismiss} theme={theme}>
      <View style={{ gap: 14 }}>
        <View style={styles.stepperRow}>
          <ArrowButton icon="chevron-left" label="Previous year" onPress={() => setYear(year - 1)} theme={theme} />
          <View style={styles.stepperText}>
            <Text style={{ fontSize: 20, fontWeight: "500", color: theme.onSurface }}>{year}</Text>
          </View>
          <ArrowButton icon="chevron-right" label="Next year" onPress={() => setYear(year + 1)} theme={theme} />
        </View>
        <View style={styles.grid}>
          {cells.map((cell) => {
            const selected = isInitial(cell.month);
            return (
              <Pressable
                key={cell.label}
                onPress={() => onPick(D.day(year, cell.month, 1))}
                accessibilityRole="button"
                android_ripple={{ foreground: true, color: theme.elevation3 }}
                style={[
                  styles.gridCell,
                  { width: unit === "month" ? "31%" : "47%", backgroundColor: selected ? theme.primary : undefined },
                ]}
              >
                <Text style={{ fontSize: 15, fontWeight: "500", color: selected ? theme.onPrimary : theme.onSurface }}>
                  {cell.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SmallDialog>
  );
};

/**
 * Edits a stat's or the data list's period: all time or the last active day, or a run of
 * calendar units, either relative to today or absolute. See `Model/Period`.
 */
const PeriodEditor = ({
  period: committed,
  onChange,
  today,
  weekStart,
  theme,
}: {
  period: StatPeriod;
  onChange: (period: StatPeriod) => void;
  today: D.Day;
  weekStart: WeekStart;
  theme: Theme;
}) => {
  // A drag in progress shows here only: changing the screen's filter on every step makes
  // the whole screen render each time, which is what made dragging lag
  const [dragged, setDragged] = React.useState<UnitPeriod | null>(null);
  const period = dragged ?? committed;
  const mode: Mode = isUnitPeriod(period) ? period.type : "all";
  // Steps can come faster than renders while dragging, so each one starts from the last.
  // Written in event handlers only: a ref written during render keeps the React Compiler away.
  const dragLatest = React.useRef<UnitPeriod | null>(null);
  // Whether the To stepper shows. A range whose ends meet is still a range while edited.
  const [showUntil, setShowUntil] = React.useState(isUnitPeriod(period) && period.from !== period.to);
  const [gridEnd, setGridEnd] = React.useState<PeriodEnd | null>(null);

  const onMode = (next: Mode) => {
    if (next === mode) return;
    if (next === "all") {
      onChange({ type: "all" });
    } else {
      const switched = switchMode(period, next, today, weekStart);
      onChange(showUntil ? switched : dropEnd(switched));
    }
  };

  const modeRow = (
    <Segments
      options={[
        { key: "all" as Mode, label: "All" },
        { key: "absolute" as Mode, label: "Absolute" },
        { key: "relative" as Mode, label: "Relative" },
      ]}
      selected={mode}
      onSelect={onMode}
      theme={theme}
    />
  );

  if (!isUnitPeriod(period)) {
    return (
      <View style={{ gap: 6 }}>
        {modeRow}
        <View style={{ marginHorizontal: -16 }}>
          <RadioButton label="All time" selected={period.type === "all"} onPress={() => onChange({ type: "all" })} />
          <RadioButton
            label="Last active day"
            selected={period.type === "last_active_day"}
            onPress={() => onChange({ type: "last_active_day" })}
          />
        </View>
      </View>
    );
  }

  const [fromUnit, toUnit] = periodEnds(period, today, weekStart);
  const endText = (end: PeriodEnd): string =>
    period.type === "relative"
      ? relativeLabel(period.unit, period[end])
      : unitLabel(end === "from" ? fromUnit : toUnit);

  const step = (end: PeriodEnd | null, n: number, dragging: boolean) => {
    const current = (dragging ? dragLatest.current : null) ?? period;
    const next = end === null ? stepBoth(current, n, weekStart) : stepEnd(current, end, n, weekStart);
    if (dragging) {
      dragLatest.current = next;
      setDragged(next);
    } else {
      onChange(next);
    }
  };
  const endDrag = () => {
    const last = dragLatest.current;
    dragLatest.current = null;
    if (last !== null && last !== committed) onChange(last);
    setDragged(null);
  };

  const pickDay = (end: PeriodEnd, absolute: AbsolutePeriod) => {
    // The picker speaks Date, so the day is handed over and taken back at its edge
    DateTimePickerAndroid.open({
      value: D.toDate(D.firstDay(end === "from" ? fromUnit : toUnit))!,
      firstDayOfWeek: weekStart === "monday" ? 1 : 0,
      onValueChange: (_event, selected) => {
        if (selected === undefined) return;
        const picked = setEndDay(absolute, end, D.fromDate(selected), weekStart);
        onChange(showUntil ? picked : dropEnd(picked));
      },
    });
  };

  const onPressText = (end: PeriodEnd): (() => void) | null => {
    if (period.type !== "absolute") return null;
    switch (period.unit) {
      case "day":
      case "week":
        return () => pickDay(end, period);
      case "month":
      case "quarter":
        return () => setGridEnd(end);
      case "year":
        return null;
    }
  };

  const ends: PeriodEnd[] = showUntil ? ["from", "to"] : ["from"];
  const interval = periodInterval(period, today, { first: null, last: null, lastActive: null }, weekStart)!;

  return (
    <View style={{ gap: 14 }}>
      {modeRow}
      <Segments
        options={UNITS}
        selected={period.unit}
        onSelect={(unit: D.PeriodUnit) => {
          const changed = changeUnit(period, unit, today, weekStart);
          onChange(showUntil ? changed : dropEnd(changed));
        }}
        theme={theme}
      />
      <View style={{ gap: 10 }}>
        <Text style={{ color: theme.onSurfaceVariant, fontSize: 12, opacity: 0.8, textAlign: "center" }}>
          Drag sideways to scroll
        </Text>
        {ends.map((end) => (
          <Stepper
            key={end}
            label={showUntil ? (end === "from" ? "From" : "To") : null}
            text={endText(end)}
            onStep={(n) => step(showUntil ? end : null, n, false)}
            onDragStep={(n) => step(showUntil ? end : null, n, true)}
            onDragEnd={endDrag}
            onReset={(() => {
              const reset = resetEnd(period, showUntil ? end : null, today, weekStart);
              return reset.from === period.from && reset.to === period.to ? null : () => onChange(reset);
            })()}
            onPressText={onPressText(end)}
            theme={theme}
          />
        ))}
      </View>
      <View style={{ alignItems: "center", gap: 4, marginTop: -10 }}>
        <Pressable
          onPress={() => {
            if (showUntil) onChange(dropEnd(period));
            setShowUntil(!showUntil);
          }}
          accessibilityRole="button"
          style={{ paddingHorizontal: 12, paddingVertical: 6 }}
        >
          <Text style={{ color: theme.primary, fontSize: 14, fontWeight: "500" }}>
            {showUntil ? "Remove end" : "+ Until…"}
          </Text>
        </Pressable>
        <Text style={{ color: theme.onSurfaceVariant, fontSize: 13 }}>{dateRangeLabel(interval.lo, interval.hi)}</Text>
      </View>
      {period.type === "absolute" && (period.unit === "month" || period.unit === "quarter") && (
        <UnitGridDialog
          visible={gridEnd !== null}
          unit={period.unit}
          initial={D.firstDay(gridEnd === "to" ? toUnit : fromUnit)}
          onPick={(day) => {
            const picked = setEndDay(period, gridEnd ?? "from", day, weekStart);
            onChange(showUntil ? picked : dropEnd(picked));
            setGridEnd(null);
          }}
          onDismiss={() => setGridEnd(null)}
          theme={theme}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  segments: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  segment: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  reset: {
    width: 32,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  stepperText: {
    flex: 1,
    minWidth: 0,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 6,
  },
  stepperTextButton: {
    borderWidth: 1,
    borderRadius: 8,
    overflow: "hidden",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  gridCell: {
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});

export default PeriodEditor;
