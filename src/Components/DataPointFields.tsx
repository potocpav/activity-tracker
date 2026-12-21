import React from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import TextField from "./TextField";
import InputWrapper, { InputWrapperRef } from "./InputWrapper";
import { Button } from "./Element";
import * as D from "../Model/Date";
import { futureHorizon } from "../Model/Activity";
import { SubUnit, WeekStart } from "../Model/StoreTypes";
import { renderUnit } from "../Model/Unit";
import { Theme } from "../Model/Theme";

/** Fields of the data point editors, for one point and for several */

/** The earliest day a data point may be dated to */
export const MILLENNIUM = D.day(2000, 1, 1);

/** Why a day can't be a data point's date, or null */
export const dateError = (day: D.Day | null, today: D.Day): string | null => {
  if (day !== null && D.compare(day, futureHorizon(today)) > 0) return "Date cannot be more than a year in the future";
  if (day !== null && D.compare(day, MILLENNIUM) < 0) return "Date must be from this millenium";
  return null;
};

/** A value's label: "Weight (kg)", or "Load - Weight (kg)" for one of several */
export const valueLabel = (subUnit: { name: string | null; unit: SubUnit }) =>
  subUnit.name === null ? renderUnit(subUnit.unit) : `${subUnit.name} - ${renderUnit(subUnit.unit)}`;

/**
 * The date: a field opening the date picker, and arrows stepping it by a day. Without a day
 * (points on different days) the arrows do nothing and `placeholder` shows.
 */
export const DateField = ({
  day,
  onChange,
  label = "Date",
  placeholder,
  today,
  weekStart,
  activityColor,
  error,
  inputRef,
  theme,
}: {
  day: D.Day | null;
  onChange: (day: D.Day) => void;
  // null where the label shows elsewhere, as in the multi-point editor
  label?: string | null;
  placeholder: string;
  today: D.Day;
  weekStart: WeekStart;
  activityColor: number;
  error: string | null;
  inputRef?: React.RefObject<InputWrapperRef | undefined>;
  theme: Theme;
}) => {
  const locale = Intl.DateTimeFormat().resolvedOptions().locale;
  const showDatePicker = () => {
    // The picker speaks Date, so the day is handed over and taken back at its edge
    DateTimePickerAndroid.open({
      value: D.toDate(day ?? today)!,
      maximumDate: D.toDate(futureHorizon(today))!,
      minimumDate: D.toDate(MILLENNIUM)!,
      firstDayOfWeek: weekStart === "monday" ? 1 : 0,
      onValueChange: (_event, selectedDate) => {
        if (selectedDate !== undefined) onChange(D.fromDate(selectedDate));
      },
    });
  };
  const canShift = (n: number) => {
    if (day === null) return false;
    const shifted = D.add(n, day);
    return D.compare(shifted, MILLENNIUM) >= 0 && D.compare(shifted, futureHorizon(today)) <= 0;
  };
  const shift = (n: number) => {
    if (day !== null && canShift(n)) onChange(D.add(n, day));
  };
  return (
    <InputWrapper error={error} ref={inputRef as any}>
      <View style={{ flex: 1, flexDirection: "row", alignItems: label ? "flex-start" : "center", gap: 10 }}>
        <Pressable
          onPress={showDatePicker}
          android_ripple={{ foreground: true, color: theme.elevation3 }}
          style={{ flex: 1 }}
        >
          <TextField
            label={label ?? undefined}
            editable={false}
            activityColor={activityColor}
            placeholder={placeholder}
            value={day ? `${D.toDate(day)!.toLocaleDateString(locale)} (${D.relativeDayName(day, today)})` : ""}
          />
        </Pressable>
        <Button onPress={() => shift(-1)} style={{ marginTop: label ? 15 : 0 }}>
          <MaterialCommunityIcons
            name="chevron-left"
            size={24}
            color={canShift(-1) ? theme.onSurface : theme.outline}
          />
        </Button>
        <Button onPress={() => shift(1)} style={{ marginTop: label ? 15 : 0 }}>
          <MaterialCommunityIcons
            name="chevron-right"
            size={24}
            color={canShift(1) ? theme.onSurface : theme.outline}
          />
        </Button>
      </View>
    </InputWrapper>
  );
};

export const NoteField = ({
  value,
  onChange,
  placeholder,
  theme,
}: {
  value: string;
  onChange: (note: string) => void;
  placeholder: string;
  theme: Theme;
}) => (
  <InputWrapper>
    <TextInput
      placeholder={placeholder}
      placeholderTextColor={theme.onSurfaceVariant}
      value={value}
      onChangeText={onChange}
      multiline
      numberOfLines={Infinity}
      style={[styles.noteInput, { color: theme.onSurface, borderColor: theme.outline }]}
    />
  </InputWrapper>
);

const styles = StyleSheet.create({
  noteInput: {
    borderWidth: 1,
    borderRadius: 5,
    padding: 10,
  },
});
