import React, { useState, FC, useRef, Fragment } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ToastAndroid,
  Pressable,
  KeyboardAvoidingView,
  TextInput,
  Alert,
} from "react-native";
import TextField from "../Components/TextField";
import { ActivityType, dayToISO, DataPoint, dayFromISO, SubUnit, ISODate, State } from "../Model/StoreTypes";
import useStore from "../Model/Store";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { CheckButton, CheckPlusButton, DeleteButton, ButtonRow, Button } from "../Components/Element";
import { futureHorizon } from "../Model/Activity";
import * as D from "../Model/Date";
import { useAppTheme, useThemePalette, Theme } from "../Model/Theme";
import { SafeAreaView } from "react-native-safe-area-context";
import { SystemBars } from "../Components/SystemBars";
import { numberToString, stringToNumber, renderUnit } from "../Model/Unit";
import { ValueEditor } from "../Components/UnitView";
import InputWrapper, { InputWrapperRef } from "../Components/InputWrapper";
import Hint from "../Components/Hint";
import TagGroupSelector from "../Components/TagGroupSelector";
import { fitTagsToGroups } from "../Model/Tags";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Crypto from "expo-crypto";
import { useToday } from "../Model/useToday";
import { withActivityLock } from "../Components/LockedActivity";
import { areUnitsEqual } from "../Model/Unit";
import { InputData, DraftInput, draftKey, draftTarget, sameInput } from "../Model/EditDraft";
import { usePreventRemove } from "@react-navigation/native";
import useEditDraftStore from "../Model/EditDraftStore";

type EditDataPointProps = {
  navigation: any;
  route: any;
};

// Return the single value if all values are the same (using JSON.stringify to compare), otherwise null
/** The earliest day a data point may be dated to */
const MILLENNIUM = D.day(2000, 1, 1);

const singleValueOrNull = (values: any[]): any | null => {
  const set = new Set(values.map((v) => JSON.stringify(v)));
  return (set.size === 1 ? values[0] : null) ?? null;
};

/** An activity's points with these uuids, in the given order; those gone are left out */
export const pointsByUuid = (activity: ActivityType, uuids: string[]): DataPoint[] => {
  const byUuid = new Map(activity.dataPoints.map((dp) => [dp.uuid, dp]));
  return uuids.flatMap((uuid) => byUuid.get(uuid) ?? []);
};

const EditDataPoint: FC<EditDataPointProps> = ({ navigation, route }) => {
  const {
    activityUuid,
    inputData,
    draftKey: reopenedKey,
  }: {
    activityUuid: string;
    inputData: InputData;
    // Set when the activity screen reopens a draft: its key, which the target may no longer match
    draftKey?: string;
  } = route.params;
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);
  const theme = useAppTheme(activity.color);
  const styles = getStyles(theme);
  const palette = useThemePalette();
  const locale = Intl.DateTimeFormat().resolvedOptions().locale;
  const weekStart = useStore((state: any) => state.weekStart);
  const dismissHint = useStore((state: any) => state.dismissHint);
  const today = useToday();
  const updateActivityDataPoint = useStore((state: any) => state.updateActivityDataPoint);
  const deleteActivityDataPointsByUuid = useStore((state: any) => state.deleteActivityDataPointsByUuid);

  // The points as they were when the screen opened, read once from the store
  const [dataPoints] = useState<DataPoint[]>(() =>
    inputData.type === "new" ? [inputData.dataPoint as DataPoint] : pointsByUuid(activity, inputData.uuids),
  );
  const editingMultiple = dataPoints.length > 1;

  // Unsaved input left behind on this very screen (the app was killed, or the activity
  // locked up), taken over once, on mount.
  const key = reopenedKey ?? draftKey(activity.uuid, inputData);
  const [restored] = useState(() => useEditDraftStore.getState().drafts[key] ?? null);
  const restoredValues = restored !== null && areUnitsEqual(restored.unit, activity.unit) ? restored.values : null;

  const date: ISODate | null = singleValueOrNull(dataPoints.map((dp) => dp.date));
  const note = singleValueOrNull(dataPoints.map((dp) => dp.note));
  const tags = singleValueOrNull(dataPoints.map((dp) => dp.tags));
  const [showErrors, setShowErrors] = useState(false);

  const [inputDay, setInputDay] = useState<D.Day | null>(() => {
    const day = restored !== null ? restored.day : date;
    return day === null ? null : dayFromISO(day);
  });
  const [inputNote, setInputNote] = useState<string>(restored?.note ?? note ?? "");
  const [inputTags, setInputTags] = useState<string[]>(
    // Fitted to the groups: a draft may name a deleted tag, and a multi-point edit may start from a conflict
    () => fitTagsToGroups(restored?.tags ?? tags ?? [], activity.tagGroups),
  );

  const dateInputRef = useRef<InputWrapperRef>(undefined);
  let dateError: string | null = null;
  if (inputDay !== null && D.compare(inputDay, futureHorizon(today)) > 0) {
    dateError = "Date cannot be more than a year in the future";
  } else if (inputDay !== null && D.compare(inputDay, MILLENNIUM) < 0) {
    dateError = "Date must be from this millenium";
  }

  let inputValues: {
    subUnit: { name: string | null; unit: SubUnit };
    /** The value the screen was opened with, before any draft */
    initial: string;
    value: [string, (text: string) => void];
  }[];

  switch (activity.unit.type) {
    case "none":
      inputValues = [];
      break;
    case "single":
      const value: number | null = singleValueOrNull(dataPoints.map((dp) => dp.value as number | undefined));
      const initial = numberToString(value, activity.unit.unit);
      inputValues = [
        {
          subUnit: { name: null, unit: activity.unit.unit },
          initial,
          value: useState<string>(restoredValues?.[""] ?? initial),
        },
      ];
      break;
    case "multiple":
      inputValues = activity.unit.values.map((u) => {
        const value: number | null = singleValueOrNull(
          dataPoints.map((dp) => {
            const value = dp.value as Record<string, number> | undefined;
            return value?.[u.name] ?? null;
          }),
        );
        const initial = numberToString(value, u.unit);
        return {
          subUnit: u,
          initial,
          value: useState<string>(restoredValues?.[u.name] ?? initial),
        };
      });
      break;
  }

  let inputValueDisabled: [string | null, (disabled: string | null) => void][] = inputValues.map((v) =>
    useState<string | null>(null),
  );
  let inputValueRefs: React.RefObject<InputWrapperRef>[] = inputValues.map((v) => useRef<InputWrapperRef>(undefined));
  let inputValueErrors: (string | null)[] = inputValues.map((v, idx) => {
    let error: string | null = null;
    let numValue = stringToNumber(v.value[0], v.subUnit.unit);
    if (inputValueDisabled[idx][0] !== null) {
      error = inputValueDisabled[idx][0];
    } else if (v.value[0] !== "" && (numValue === null || isNaN(numValue))) {
      error = "Enter a valid value";
    }
    return error;
  });

  let valueRef = useRef<InputWrapperRef>(undefined);
  let emptyValueError = null;
  if (activity.unit.type !== "none" && !inputValues.find((v) => v.value[0] !== "")) {
    if (activity.unit.type === "single") {
      emptyValueError = "Enter a value";
    } else {
      emptyValueError = "Enter at least one value";
    }
  }

  // Keep the input as a draft, so it survives the screen going away without being saved
  // (the app killed, or a locked activity locking up). Each edit target has its own, and
  // the activity screen lists them. Written on every change: when the app is backgrounded,
  // a locked activity unmounts this screen before anything else could get to it.
  // Input that is as the screen opened is not worth restoring, so it leaves no draft.
  const setDraft = useEditDraftStore((state) => state.setDraft);
  const clearDraft = useEditDraftStore((state) => state.clearDraft);
  const valuesOf = (pick: (v: (typeof inputValues)[number]) => string) =>
    Object.fromEntries(inputValues.map((v) => [v.subUnit.name ?? "", pick(v)]));
  const input: DraftInput = {
    day: inputDay === null ? null : dayToISO(inputDay),
    note: inputNote,
    tags: inputTags,
    values: valuesOf((v) => v.value[0]),
  };
  // The input as the screen opened, before any draft was restored
  const initialInput: DraftInput = {
    day: date,
    note: note ?? "",
    tags: tags ?? [],
    values: valuesOf((v) => v.initial),
  };
  React.useEffect(() => {
    if (sameInput(input, initialInput)) {
      clearDraft(key);
    } else {
      setDraft({
        ...input,
        key,
        activityUuid: activity.uuid,
        // A reopened draft keeps the target it was started on
        target: restored?.target ?? draftTarget(inputData),
        savedAt: Date.now(),
        unit: activity.unit,
      });
    }
  }, [key, activity.unit, inputDay, inputNote, inputTags, ...inputValues.map((v) => v.value[0])]);

  // Leaving on purpose with changes asks to discard them, rather than leaving a draft.
  // Saving, deleting and duplicating leave without asking.
  const leaving = useRef(false);
  const changed = !sameInput(input, initialInput);
  usePreventRemove(changed, ({ data }) => {
    if (leaving.current) {
      navigation.dispatch(data.action);
      return;
    }
    Alert.alert(
      "Discard changes?",
      inputData.type === "new" ? "The new data point will not be saved." : "Your changes will not be saved.",
      [
        { text: "Keep editing", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => {
            clearDraft(key);
            leaving.current = true;
            navigation.dispatch(data.action);
          },
        },
      ],
      // Back closes the dialog and keeps editing
      { cancelable: true },
    );
  });

  React.useEffect(() => {
    if (restored !== null && !sameInput(input, initialInput)) {
      ToastAndroid.show("Restored unsaved changes", ToastAndroid.SHORT);
    }
  }, []);

  const deleteDataPointWrapper = () => {
    deleteActivityDataPointsByUuid(
      activityUuid,
      dataPoints.map((dp) => dp.uuid),
    );
    clearDraft(key);
    leaving.current = true;
    navigation.goBack();
  };

  const saveDataPointWrapper = () => {
    dismissHint("save_data_point");
    // check for errors
    let hasError = false;

    if (dateError !== null) {
      dateInputRef?.current?.highlightError();
      hasError = true;
    }
    if (emptyValueError !== null) {
      valueRef?.current?.highlightError();
      hasError = true;
    }
    if (inputValueErrors.find((e) => e !== null) !== undefined) {
      inputValueRefs.forEach((ref, idx) => {
        if (inputValueErrors[idx] !== null) {
          ref.current?.highlightError();
        }
      });
      hasError = true;
    }

    if (hasError) {
      setShowErrors(true);
      return;
    }

    // all is OK, save the data point
    let newValue: any;
    switch (activity.unit.type) {
      case "none":
        newValue = undefined;
        break;
      case "single":
        if (inputValues[0].value[0] === "") {
          // empty value, do not set the sub-value to anything
        } else {
          newValue = stringToNumber(inputValues[0].value[0], activity.unit.unit);
        }
        break;
      case "multiple":
        newValue = {};
        for (const inputValue of inputValues) {
          if (inputValue.value[0] === "") {
            // empty value, do not set the sub-value to anything
          } else {
            const value = stringToNumber(inputValue.value[0], inputValue.subUnit.unit);
            if (inputValue.subUnit.name !== null) {
              newValue[inputValue.subUnit.name] = value;
            } else {
              console.error("Sub-unit name is null");
            }
          }
        }
        break;
    }

    const note = inputNote === "" ? {} : { note: inputNote };
    const newPoint: DataPoint = {
      uuid: Crypto.randomUUID(),
      date: dayToISO(inputDay as D.Day), // TODO: handle null case
      ...(newValue === undefined ? {} : { value: newValue }),
      ...(inputTags.length > 0 ? { tags: inputTags } : {}),
      ...note,
    };
    const newIndex = updateActivityDataPoint(
      activityUuid,
      inputData.type === "new" ? undefined : dataPoints[0].uuid,
      newPoint,
    );
    // Saved, so there is nothing left to restore
    clearDraft(key);
    leaving.current = true;
    return { index: newIndex, dataPoint: newPoint };
  };

  const duplicateDataPointWrapper = () => {
    const res = saveDataPointWrapper();
    if (res !== undefined) {
      ToastAndroid.show("Data point saved", ToastAndroid.SHORT);
      navigation.replace("EditDataPoint", {
        activityUuid,
        inputData: { type: "new", dataPoint: res.dataPoint },
      });
    }
  };

  const showDatePicker = () => {
    // The picker speaks Date, so the day is handed over and taken back at its edge
    DateTimePickerAndroid.open({
      value: D.toDate(inputDay ?? today)!,
      maximumDate: D.toDate(futureHorizon(today))!,
      minimumDate: D.toDate(MILLENNIUM)!,
      firstDayOfWeek: weekStart === "monday" ? 1 : 0,
      onValueChange: (event, selectedDate) => {
        if (selectedDate !== undefined) {
          setInputDay(D.fromDate(selectedDate));
        }
      },
    });
  };

  // Steps the date by whole days, within the range the date may take. Does nothing when
  // several data points with different dates are edited: there is no single day to step from.
  const canShiftDay = (n: number) => {
    if (inputDay === null) return false;
    const shifted = D.add(n, inputDay);
    return D.compare(shifted, MILLENNIUM) >= 0 && D.compare(shifted, futureHorizon(today)) <= 0;
  };
  const shiftDay = (n: number) => {
    if (inputDay !== null && canShiftDay(n)) {
      setInputDay(D.add(n, inputDay));
    }
  };

  React.useEffect(() => {
    navigation.setOptions({
      title:
        inputData.type === "new"
          ? "New data point"
          : editingMultiple
            ? `Editing ${dataPoints.length} data points`
            : `Editing data point`,
      headerStyle: { backgroundColor: theme.header },
      headerTintColor: theme.onHeader,
      headerRight: () => (
        <ButtonRow>
          {inputData.type === "edit" && <DeleteButton onPress={deleteDataPointWrapper} color={theme.onHeader} />}
          <CheckPlusButton onPress={duplicateDataPointWrapper} color={theme.onHeader} />
          <CheckButton
            onPress={() => {
              saveDataPointWrapper() && navigation.goBack();
            }}
            color={theme.onHeader}
          />
        </ButtonRow>
      ),
    });
  }, [
    navigation,
    theme,
    activity,
    inputDay,
    ...inputValues.map((inputValue: any) => inputValue.value[0]),
    inputTags,
    inputNote,
    dateError,
    emptyValueError,
    inputValueErrors,
  ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={100}>
      <Hint hint="save_data_point" />
      <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
      <ScrollView>
        <SafeAreaView style={{ gap: 10, padding: 10 }} edges={["left", "right", "bottom"]}>
          <InputWrapper error={showErrors ? dateError : null} ref={dateInputRef}>
            <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <Pressable
                onPress={showDatePicker}
                android_ripple={{ foreground: true, color: theme.elevation3 }}
                style={{ flex: 1 }}
              >
                <TextField
                  label="Date"
                  editable={false}
                  activityColor={activity.color}
                  value={
                    inputDay
                      ? `${D.toDate(inputDay)!.toLocaleDateString(locale)} (${D.relativeDayName(inputDay, today)})`
                      : "Select date"
                  }
                />
              </Pressable>
              <Button onPress={() => shiftDay(-1)} style={{ marginTop: 15 }}>
                <MaterialCommunityIcons
                  name="chevron-left"
                  size={24}
                  color={canShiftDay(-1) ? theme.onSurface : theme.outline}
                />
              </Button>
              <Button onPress={() => shiftDay(1)} style={{ marginTop: 15 }}>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={24}
                  color={canShiftDay(1) ? theme.onSurface : theme.outline}
                />
              </Button>
            </View>
          </InputWrapper>

          <InputWrapper>
            <TextInput
              placeholder="Note (optional)"
              value={inputNote}
              onChangeText={setInputNote}
              multiline
              numberOfLines={Infinity}
              style={styles.noteInput}
            />
          </InputWrapper>

          {activity.tagGroups.length > 0 && (
            <View style={{ gap: 5 }}>
              <Text style={{ color: theme.onSurfaceVariant, fontSize: 16 }}>Tags:</Text>
              <TagGroupSelector
                mode="single"
                groups={activity.tagGroups}
                selected={inputTags}
                onChange={setInputTags}
                palette={palette}
                theme={theme}
              />
            </View>
          )}

          {activity.unit.type !== "none" && (
            <InputWrapper error={showErrors ? emptyValueError : null} ref={valueRef}>
              <Text style={styles.header}>{activity.unit.type === "single" ? "Value:" : "Values:"}</Text>

              <View>
                {inputValues.map(
                  (
                    inputValue: {
                      subUnit: { name: string | null; unit: SubUnit };
                      value: [string, (text: string) => void];
                    },
                    index: number,
                  ) => (
                    <ValueEditor
                      activityColor={activity.color}
                      key={inputValue.subUnit.name ?? "value"}
                      unit={inputValue.subUnit.unit}
                      error={showErrors ? inputValueErrors[index] : null}
                      inputWrapperRef={inputValueRefs[index]}
                      label={
                        inputValue.subUnit.name === null
                          ? renderUnit(inputValue.subUnit.unit)
                          : `${inputValue.subUnit.name} - ${renderUnit(inputValue.subUnit.unit)}`
                      } // TODO: better label
                      value={inputValue.value[0]}
                      onChange={inputValue.value[1]}
                      setSubmitDisabled={inputValueDisabled[index][1]}
                    />
                  ),
                )}
              </View>
            </InputWrapper>
          )}
        </SafeAreaView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    content: {
      marginTop: 10,
      flex: 1,
      padding: 10,
    },
    tagsContainer: {
      flexDirection: "row",
      flexWrap: "wrap",
    },
    header: {
      color: theme.onSurfaceVariant,
      fontSize: 16,
    },
    noteInput: {
      color: theme.onSurface,
      borderColor: theme.outline,
      borderWidth: 1,
      borderRadius: 5,
      padding: 10,
    },
  });

export default withActivityLock(EditDataPoint);
