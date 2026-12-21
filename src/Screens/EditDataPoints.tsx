import React, { useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, ToastAndroid, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { usePreventRemove } from "@react-navigation/native";
import useStore from "../Model/Store";
import { ActivityType, DataPoint, SubUnit, TagName, dayFromISO, dayToISO } from "../Model/StoreTypes";
import * as D from "../Model/Date";
import { Theme, useAppTheme, useThemePalette } from "../Model/Theme";
import { numberToString, stringToNumber, areUnitsEqual } from "../Model/Unit";
import { tagInGroup } from "../Model/Tags";
import { useToday } from "../Model/useToday";
import { DraftInput, draftKey } from "../Model/EditDraft";
import useEditDraftStore from "../Model/EditDraftStore";
import { EditedField, PointEdits, editDataPoints, groupField, sharedValue, valueField } from "../Model/MultiEdit";
import { SystemBars } from "../Components/SystemBars";
import { ButtonRow, CheckButton, DeleteButton } from "../Components/Element";
import { DateField, NoteField, dateError as dateErrorOf, valueLabel } from "../Components/DataPointFields";
import { ValueEditor } from "../Components/UnitView";
import TagGroupSelector from "../Components/TagGroupSelector";
import { InputWrapperRef } from "../Components/InputWrapper";

type SubUnitRow = { name: string | null; unit: SubUnit };

const subUnitsOf = (activity: ActivityType): SubUnitRow[] =>
  activity.unit.type === "single"
    ? [{ name: null, unit: activity.unit.unit }]
    : activity.unit.type === "multiple"
      ? activity.unit.values
      : [];

const pointValue = (point: DataPoint, name: string | null): number | null => {
  if (name === null) return typeof point.value === "number" ? point.value : null;
  return typeof point.value === "object" && point.value !== null ? (point.value[name] ?? null) : null;
};

/** What the screen opened with: each field's shared value, or that the points differ */
type Initial = {
  day: D.Day | null;
  note: string;
  noteDiffers: boolean;
  values: Record<string, string>;
  valuesDiffer: Record<string, boolean>;
  tags: Record<string, TagName | null>;
  tagsDiffer: Record<string, boolean>;
};

const initialOf = (activity: ActivityType, points: DataPoint[]): Initial => {
  const date = sharedValue(points.map((p) => p.date));
  const note = sharedValue(points.map((p) => p.note ?? ""));
  const values: Record<string, string> = {};
  const valuesDiffer: Record<string, boolean> = {};
  for (const sub of subUnitsOf(activity)) {
    const shared = sharedValue(points.map((p) => pointValue(p, sub.name)));
    values[sub.name ?? ""] = shared === undefined ? "" : numberToString(shared.value, sub.unit);
    valuesDiffer[sub.name ?? ""] = shared === undefined;
  }
  const tags: Record<string, TagName | null> = {};
  const tagsDiffer: Record<string, boolean> = {};
  for (const group of activity.tagGroups) {
    const shared = sharedValue(points.map((p) => tagInGroup(p.tags, group)));
    tags[group.uuid] = shared?.value ?? null;
    tagsDiffer[group.uuid] = shared === undefined;
  }
  return {
    day: date === undefined ? null : dayFromISO(date.value),
    note: note?.value ?? "",
    noteDiffers: note === undefined,
    values,
    valuesDiffer,
    tags,
    tagsDiffer,
  };
};

/**
 * Edits several data points at once. Every field is a row with a checkbox: a checked row
 * is set on all the points, an unchecked one is left as it is on each. Changing a row
 * checks it; unchecking puts it back as it opened. Fields the points share show their
 * value; others show that they differ.
 */
const EditDataPoints = ({ navigation, route }: { navigation: any; route: any }) => {
  const { activityUuid, inputData, draftKey: reopenedKey } = route.params;
  const uuids: string[] = inputData.uuids;
  const activity: ActivityType = useStore((state: any) => state.activities[activityUuid]);
  const weekStart = useStore((state: any) => state.weekStart);
  const replaceActivityDataPoints = useStore((state: any) => state.replaceActivityDataPoints);
  const deleteActivityDataPointsByUuid = useStore((state: any) => state.deleteActivityDataPointsByUuid);
  const theme = useAppTheme(activity.color);
  const palette = useThemePalette();
  const styles = getStyles(theme);
  const today = useToday();
  const subUnits = subUnitsOf(activity);

  // The points as they were when the screen opened, read once from the store
  const [points] = useState<DataPoint[]>(() => {
    const byUuid = new Map(activity.dataPoints.map((dp) => [dp.uuid, dp]));
    return uuids.flatMap((uuid) => byUuid.get(uuid) ?? []);
  });
  const [initial] = useState(() => initialOf(activity, points));

  // A draft left behind on this screen, taken over once
  const key: string = reopenedKey ?? draftKey(activity.uuid, inputData);
  const [restored] = useState(() => {
    const draft = useEditDraftStore.getState().drafts[key];
    return draft?.edited !== undefined && areUnitsEqual(draft.unit, activity.unit) ? draft : null;
  });
  const restoredEdits = new Set<string>(restored?.edited ?? []);
  const fromDraft = (field: EditedField) => restored !== null && restoredEdits.has(field);

  const [edited, setEdited] = useState<EditedField[]>(() => [...restoredEdits] as EditedField[]);
  const [day, setDay] = useState<D.Day | null>(() =>
    fromDraft("date") && restored!.day !== null ? dayFromISO(restored!.day) : initial.day,
  );
  const [note, setNote] = useState(() => (fromDraft("note") ? restored!.note : initial.note));
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(initial.values).map(([name, value]) => [
        name,
        fromDraft(valueField(name)) ? (restored!.values[name] ?? "") : value,
      ]),
    ),
  );
  const [tags, setTags] = useState<Record<string, TagName | null>>(() =>
    Object.fromEntries(
      activity.tagGroups.map((group) => [
        group.uuid,
        fromDraft(groupField(group.uuid)) ? tagInGroup(restored!.tags, group) : initial.tags[group.uuid],
      ]),
    ),
  );
  // Values that can't be saved yet, such as a running timer
  const [blocked, setBlocked] = useState<Record<string, string | null>>({});
  const [showErrors, setShowErrors] = useState(false);

  const isEdited = (field: EditedField) => edited.includes(field);
  const markEdited = (field: EditedField) =>
    setEdited((current) => (current.includes(field) ? current : [...current, field]));
  // Unchecking a row puts it back as it opened
  const toggle = (field: EditedField) => {
    if (!isEdited(field)) {
      markEdited(field);
      return;
    }
    setEdited((current) => current.filter((f) => f !== field));
    if (field === "date") setDay(initial.day);
    else if (field === "note") setNote(initial.note);
    else if (field.startsWith("value:")) {
      const name = field.slice("value:".length);
      setValues((current) => ({ ...current, [name]: initial.values[name] }));
      setBlocked((current) => ({ ...current, [name]: null }));
    } else {
      const groupUuid = field.slice("group:".length);
      setTags((current) => ({ ...current, [groupUuid]: initial.tags[groupUuid] }));
    }
  };

  // Errors, on checked rows only
  const dateInputRef = useRef<InputWrapperRef>(undefined);
  const dateError = !isEdited("date") ? null : day === null ? "Choose a date" : dateErrorOf(day, today);
  const valueRefs = useRef<Record<string, React.RefObject<InputWrapperRef | undefined>>>({});
  const valueError = (sub: SubUnitRow): string | null => {
    const name = sub.name ?? "";
    if (!isEdited(valueField(sub.name))) return null;
    if (blocked[name]) return blocked[name];
    const text = values[name];
    const number = stringToNumber(text, sub.unit);
    return text !== "" && (number === null || isNaN(number)) ? "Enter a valid value" : null;
  };

  // The draft: what is checked, and the input of those rows
  const setDraft = useEditDraftStore((state) => state.setDraft);
  const clearDraft = useEditDraftStore((state) => state.clearDraft);
  React.useEffect(() => {
    if (edited.length === 0) {
      clearDraft(key);
      return;
    }
    const input: DraftInput = {
      day: day === null ? null : dayToISO(day),
      note,
      tags: Object.values(tags).filter((tag): tag is TagName => tag !== null),
      values,
      edited,
    };
    setDraft({
      ...input,
      key,
      activityUuid: activity.uuid,
      target: { type: "edit", uuids },
      savedAt: Date.now(),
      unit: activity.unit,
    });
  }, [key, edited, day, note, tags, values]);

  React.useEffect(() => {
    if (restored !== null && restored.edited!.length > 0) {
      ToastAndroid.show("Restored unsaved changes", ToastAndroid.SHORT);
    }
  }, []);

  // Leaving with checked rows asks to discard them; saving and deleting leave without asking
  const leaving = useRef(false);
  usePreventRemove(edited.length > 0, ({ data }) => {
    if (leaving.current) {
      navigation.dispatch(data.action);
      return;
    }
    Alert.alert(
      "Discard changes?",
      "Your changes will not be saved.",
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
      { cancelable: true },
    );
  });

  const save = () => {
    const invalidValues = subUnits.filter((sub) => valueError(sub) !== null);
    if (dateError !== null || invalidValues.length > 0) {
      if (dateError !== null) dateInputRef.current?.highlightError();
      for (const sub of invalidValues) valueRefs.current[sub.name ?? ""]?.current?.highlightError();
      setShowErrors(true);
      return;
    }
    const edits: PointEdits = {};
    if (isEdited("date") && day !== null) edits.date = dayToISO(day);
    if (isEdited("note")) edits.note = note;
    for (const sub of subUnits) {
      if (!isEdited(valueField(sub.name))) continue;
      const text = values[sub.name ?? ""];
      edits.values = { ...edits.values, [sub.name ?? ""]: text === "" ? null : stringToNumber(text, sub.unit) };
    }
    for (const group of activity.tagGroups) {
      if (isEdited(groupField(group.uuid))) edits.tags = { ...edits.tags, [group.uuid]: tags[group.uuid] };
    }
    // The points as they are now, in case they changed while this screen was open
    const current = useStore.getState().activities[activityUuid];
    const byUuid = new Map(current.dataPoints.map((dp) => [dp.uuid, dp]));
    const targets = uuids.flatMap((uuid) => byUuid.get(uuid) ?? []);
    replaceActivityDataPoints(activityUuid, editDataPoints(targets, edits, current.unit, current.tagGroups));
    clearDraft(key);
    leaving.current = true;
    ToastAndroid.show(`${targets.length} data points saved`, ToastAndroid.SHORT);
    navigation.goBack();
  };

  const remove = () =>
    Alert.alert(`Delete ${points.length} data points?`, "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteActivityDataPointsByUuid(activityUuid, uuids);
          clearDraft(key);
          leaving.current = true;
          navigation.goBack();
        },
      },
    ]);

  React.useEffect(() => {
    navigation.setOptions({
      title: `Editing ${points.length} data points`,
      headerStyle: { backgroundColor: theme.header },
      headerTintColor: theme.onHeader,
      headerRight: () => (
        <ButtonRow>
          <DeleteButton onPress={remove} color={theme.onHeader} />
          <CheckButton onPress={save} color={theme.onHeader} />
        </ButtonRow>
      ),
    });
  });

  const Row = ({ field, children }: { field: EditedField; children: React.ReactNode }) => {
    const checked = isEdited(field);
    return (
      <View style={styles.row}>
        <Pressable
          onPress={() => toggle(field)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel="Change this on all points"
          hitSlop={8}
          style={styles.checkbox}
        >
          <MaterialCommunityIcons
            name={checked ? "checkbox-marked" : "checkbox-blank-outline"}
            size={24}
            color={checked ? theme.primary : theme.onSurfaceVariant}
          />
        </Pressable>
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={100}>
      <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <SafeAreaView style={{ gap: 10, padding: 10 }} edges={["left", "right", "bottom"]}>
          <Text style={styles.hint}>
            Checked fields are set on all {points.length} points; others stay as they are.
          </Text>

          {Row({
            field: "date",
            children: (
              <DateField
                day={day}
                onChange={(next) => {
                  setDay(next);
                  markEdited("date");
                }}
                placeholder={initial.day === null ? "Different dates" : "Select date"}
                today={today}
                weekStart={weekStart}
                activityColor={activity.color}
                error={showErrors ? dateError : null}
                inputRef={dateInputRef}
                theme={theme}
              />
            ),
          })}

          {subUnits.map((sub) => {
            const name = sub.name ?? "";
            const field = valueField(sub.name);
            valueRefs.current[name] ??= { current: undefined };
            return (
              <React.Fragment key={field}>
                {Row({
                  field,
                  children: (
                    <ValueEditor
                      activityColor={activity.color}
                      unit={sub.unit}
                      label={valueLabel(sub)}
                      placeholder={
                        isEdited(field)
                          ? "Empty: removes the value"
                          : initial.valuesDiffer[name]
                            ? "Different values"
                            : undefined
                      }
                      error={showErrors ? valueError(sub) : null}
                      inputWrapperRef={valueRefs.current[name] as any}
                      value={values[name]}
                      onChange={(text) => {
                        setValues((current) => ({ ...current, [name]: text }));
                        markEdited(field);
                      }}
                      setSubmitDisabled={(reason) => setBlocked((current) => ({ ...current, [name]: reason }))}
                    />
                  ),
                })}
              </React.Fragment>
            );
          })}

          {Row({
            field: "note",
            children: (
              <NoteField
                value={note}
                onChange={(text) => {
                  setNote(text);
                  markEdited("note");
                }}
                placeholder={
                  isEdited("note") ? "Empty: removes the note" : initial.noteDiffers ? "Different notes" : "Note"
                }
                theme={theme}
              />
            ),
          })}

          {activity.tagGroups.length > 0 && <Text style={styles.header}>Tags:</Text>}
          {activity.tagGroups.map((group) => {
            const field = groupField(group.uuid);
            const tag = tags[group.uuid];
            return (
              <React.Fragment key={field}>
                {Row({
                  field,
                  children: (
                    <View style={{ gap: 4 }}>
                      <TagGroupSelector
                        mode="single"
                        groups={[group]}
                        selected={tag === null ? [] : [tag]}
                        onChange={(selected) => {
                          setTags((current) => ({ ...current, [group.uuid]: tagInGroup(selected, group) }));
                          markEdited(field);
                        }}
                        palette={palette}
                        theme={theme}
                      />
                      {!isEdited(field) && initial.tagsDiffer[group.uuid] && (
                        <Text style={styles.hint}>Different tags</Text>
                      )}
                    </View>
                  ),
                })}
              </React.Fragment>
            );
          })}
        </SafeAreaView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
    },
    checkbox: {
      paddingTop: 22,
    },
    header: {
      color: theme.onSurfaceVariant,
      fontSize: 16,
    },
    hint: {
      color: theme.onSurfaceVariant,
      fontSize: 13,
    },
  });

export default EditDataPoints;
