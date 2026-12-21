import React, { useState, FC, useRef } from "react";
import { View, Text, StyleSheet, ScrollView, Alert, KeyboardAvoidingView, Pressable, TextInput } from "react-native";
import Menu from "../Components/Menu";
import {
  ActivityType,
  NewActivity,
  SetTag,
  SetTagGroup,
  Tag,
  TagGroup,
  SubUnit,
  Unit,
  WeightUnit,
  State,
  defaultDataFilter,
} from "../Model/StoreTypes";
import TextField from "../Components/TextField";
import SegmentedButtons from "../Components/SegmentedButtons";
import { stringToNumber } from "../Model/Unit";
import useStore from "../Model/Store";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import ColorPicker from "../Components/ColorPicker";
import TagDialog from "../Components/TagDialog";
import { useAppTheme, useThemePalette, Theme } from "../Model/Theme";
import { defaultCalendar, defaultGraphs, defaultStats, defaultBleScaleGraphs } from "../Model/DefaultActivity";
import { SafeAreaView } from "react-native-safe-area-context";
import { SystemBars } from "../Components/SystemBars";
import { UnitEditor } from "../Components/UnitView";
import InputWrapper, { InputWrapperRef } from "../Components/InputWrapper";
import { ListIcon, ListItem } from "../Components/List";
import SmallDialog from "../Components/SmallDialog";
import { CheckButton, DeleteButton, ButtonRow, Button, ColorButton, PlusIcon, Switch } from "../Components/Element";
import * as Crypto from "expo-crypto";
import { withActivityLock } from "../Components/LockedActivity";
import Hint from "../Components/Hint";
import DraggableItem, { DragState } from "../Components/DraggableItem";
import TagGroupsSaveDialog from "../Components/TagGroupsSaveDialog";
import { applyTagGroups, conflictFilter, TagConflict, TagGroupsChange } from "../Model/Tags";
import { emptyPointFilter, listFilterOf } from "../Model/Filter";
import { useSharedValue } from "react-native-reanimated";
import { GestureDetector, Pressable as GesturePressable } from "react-native-gesture-handler";

/** A tag group as edited here; `key` identifies a group that has no uuid yet */
type EditedGroup = SetTagGroup & { key: string };

const editedGroups = (groups: TagGroup[]): EditedGroup[] =>
  groups.map((group) => ({
    key: group.uuid,
    uuid: group.uuid,
    tags: group.tags.map((t: Tag) => ({ oldTagName: t.name, name: t.name, color: t.color })),
  }));

const GROUP_ROW_HEIGHT = 44;

/** One group's tags as joined segments, reordered by long-pressing and dragging a tag */
const TagRow = ({
  tags,
  onPressTag,
  onAddTag,
  onReorder,
  palette,
  theme,
}: {
  tags: SetTag[];
  onPressTag: (tag: SetTag) => void;
  // The trailing "+" segment, which adds a tag to the group
  onAddTag: () => void;
  onReorder: (tags: SetTag[]) => void;
  palette: string[];
  theme: Theme;
}) => {
  const dragState = useSharedValue<DragState | null>(null);
  const sizes = useSharedValue<number[]>([]);
  React.useLayoutEffect(() => {
    dragState.set(null);
  }, [tags, dragState]);
  const tagKey = (tag: SetTag) => tag.oldTagName ?? `new:${tag.name}`;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {tags.map((tag, index) => (
          <DraggableItem
            key={tagKey(tag)}
            horizontal
            sizes={sizes}
            dragState={dragState}
            index={index}
            itemKey={tagKey(tag)}
            onMove={(from: number, to: number) => {
              const reordered = [...tags];
              const [moved] = reordered.splice(from, 1);
              reordered.splice(to, 0, moved);
              onReorder(reordered);
            }}
            numberOfItems={tags.length}
          >
            {(dragGesture) => (
              <GesturePressable
                simultaneousWith={dragGesture}
                onPress={() => onPressTag(tag)}
                // A long press starts a drag; handling it here keeps the release from counting as a press
                onLongPress={() => {}}
                delayLongPress={300}
                android_ripple={{ foreground: true, color: theme.elevation3 }}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 6,
                  overflow: "hidden",
                  backgroundColor: palette[tag.color],
                  borderTopLeftRadius: index === 0 ? 8 : 0,
                  borderBottomLeftRadius: index === 0 ? 8 : 0,
                  borderLeftWidth: index === 0 ? 0 : 1,
                  borderLeftColor: theme.surface,
                }}
              >
                <Text
                  style={{ fontSize: 14, lineHeight: 20, fontWeight: "500", letterSpacing: 0.1, color: theme.surface }}
                >
                  {tag.name}
                </Text>
              </GesturePressable>
            )}
          </DraggableItem>
        ))}
        <Pressable
          onPress={onAddTag}
          android_ripple={{ foreground: true, color: theme.elevation3 }}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 5,
            overflow: "hidden",
            borderWidth: 1,
            borderLeftWidth: 0,
            borderColor: theme.outline,
            borderTopRightRadius: 8,
            borderBottomRightRadius: 8,
          }}
        >
          <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "500", color: theme.onSurfaceVariant }}>+</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

type SpecialType = "ble_scale" | null;

type EditActivityProps = {
  navigation: any;
  route: any;
};

const isSupersetOf = (set1: Set<string>, set2: Set<string>) => {
  for (const item of set2) {
    if (!set1.has(item)) {
      return false;
    }
  }
  return true;
};

const EditActivity: FC<EditActivityProps> = ({ navigation, route }) => {
  // An existing activity is edited by uuid; a new one is created in the given tab
  const activityUuid: string | undefined = route.params.activityUuid;
  const tabUuid: string | undefined = route.params.tabUuid;
  const activity: ActivityType | null =
    useStore((state: State) => (activityUuid === undefined ? undefined : state.activities[activityUuid])) ?? null;
  const palette = useThemePalette();
  const updateActivity = useStore((state: any) => state.updateActivity);
  const createActivity = useStore((state: any) => state.createActivity);
  const setTagGroups = useStore((state: any) => state.setTagGroups);
  const setUnit = useStore((state: any) => state.setUnit);

  const [showErrors, setShowErrors] = useState(false);
  const [showTagDialogErrors, setShowTagDialogErrors] = useState(false);

  const [unitMode, setUnitMode] = useState<"yes_no" | "measurable" | null>(
    (() => {
      if (!activity) {
        return null;
      } else {
        switch (activity.unit.type) {
          case "none":
            return "yes_no";
          case "single":
            return "measurable";
          case "multiple":
            return "measurable";
        }
      }
    })(),
  );

  const [activityNameInput, setActivityNameInput] = useState(activity?.name ?? "");
  const activityNameInputRef = useRef<InputWrapperRef>(undefined);
  let activityNameError: string | null = null;
  if (activityNameInput === "") {
    activityNameError = "Enter activity name";
  }

  let unitModeError = null;
  const unitModeInputRef = useRef<InputWrapperRef>(undefined);
  if (unitMode === null) {
    unitModeError = "Choose measurement type";
  }

  const [singleUnitInput, setSingleUnitInput] = useState<SubUnit | null>(
    (() => {
      if (!activity) {
        return null;
      } else {
        switch (activity.unit.type) {
          case "none":
            return null;
          case "single":
            return activity.unit.unit;
          case "multiple":
            return activity.unit.values[0].unit;
        }
      }
    })(),
  );

  const [selectedColor, setSelectedColor] = useState(
    activity === null ? Math.floor(Math.random() * palette.length) : activity.color,
  );
  const theme = useAppTheme(selectedColor);
  const styles = getStyles(theme);
  const [activityDescriptionInput, setActivityDescriptionInput] = useState(activity?.description ?? "");

  // Missing oldName represents there is no old name
  // null oldName represents that the old value comes from a single-valued unit
  // String oldName represents the old value name from a multi-valued unit
  const [oldUnitMap, setOldUnitMap] = useState<{ oldName: string | null; newIndex: number }[]>(
    (() => {
      if (!activity) {
        return [];
      } else {
        switch (activity.unit.type) {
          case "none":
            return [];
          case "single":
            return [{ oldName: null, newIndex: 0 }];
          case "multiple":
            return activity.unit.values.map((u, index: number) => ({ oldName: u.name, newIndex: index }));
        }
      }
    })(),
  );

  const emptyMultiUnit = { name: "", unit: null, nameRef: null, unitRef: null, nameError: null, unitError: null };

  const computeMultiUnitInputErrors = (
    vals: { name: string; unit: SubUnit | null; nameRef: InputWrapperRef | null; unitRef: InputWrapperRef | null }[],
  ) => {
    return vals.map((val, idx) => {
      return {
        ...val,
        nameError:
          val.name === ""
            ? "Enter a name"
            : vals.findIndex((u) => u.name === val.name) !== idx
              ? "Name must be unique"
              : null,
        unitError: val.unit === null ? "Select a unit" : null,
      };
    });
  };

  const [multiUnitInput, setMultiUnitInputInternal] = useState<
    {
      name: string;
      unit: SubUnit | null;
      nameRef: InputWrapperRef | null;
      unitRef: InputWrapperRef | null;
      nameError: string | null;
      unitError: string | null;
    }[]
  >(
    (() => {
      let res = [];
      if (!activity) {
        res = [emptyMultiUnit];
      } else {
        switch (activity.unit.type) {
          case "none":
            res = [emptyMultiUnit];
            break;
          case "single":
            res = [{ ...emptyMultiUnit, unit: activity.unit.unit }];
            break;
          case "multiple":
            res = activity.unit.values.map((u: { name: string; unit: SubUnit }) => ({
              ...emptyMultiUnit,
              name: u.name,
              unit: u.unit,
            }));
            break;
        }
      }
      return computeMultiUnitInputErrors(res);
    })(),
  );

  const setMultiUnitInput = (
    vals: { name: string; unit: SubUnit | null; nameRef: InputWrapperRef | null; unitRef: InputWrapperRef | null }[],
  ) => {
    setMultiUnitInputInternal(computeMultiUnitInputErrors(vals));
  };

  const [tagDialogVisible, setTagDialogVisible] = useState(false);
  const [groupState, setGroupStateRaw] = useState<EditedGroup[]>(() => editedGroups(activity?.tagGroups ?? []));
  // A group left without tags is gone
  const setGroupState = (groups: EditedGroup[]) => setGroupStateRaw(groups.filter((g) => g.tags.length > 0));
  const tagState = groupState.flatMap((group) => group.tags);
  const groupDragState = useSharedValue<DragState | null>(null);
  React.useLayoutEffect(() => {
    groupDragState.set(null);
  }, [groupState, groupDragState]);
  // The group the dialog's tag goes to: an index into `groupState`, or -1 for a new group
  const [tagDialogGroup, setTagDialogGroup] = useState(-1);
  // What saving would do to the points and filters, while the save dialog asks
  const [pendingTagChange, setPendingTagChange] = useState<TagGroupsChange | null>(null);
  const [tagDialogName, setTagDialogName] = useState("");
  const [tagDialogNameInput, setTagDialogNameInput] = useState("");
  const tagDialogNameInputRef = useRef<InputWrapperRef>(undefined);
  let tagDialogNameError: string | null = null;
  if (tagDialogNameInput === "") {
    tagDialogNameError = "Enter a tag name";
  } else if (tagDialogNameInput !== tagDialogName && tagState.map((t: SetTag) => t.name).includes(tagDialogNameInput)) {
    tagDialogNameError = "A tag with this name already exists";
  }
  const [tagDialogColorInput, setTagDialogColorInput] = useState(0);

  const [colorDialogVisible, setColorDialogVisible] = useState(false);

  const [lockedInput, setLockedInput] = useState(activity?.locked ?? false);

  const [specialType, setSpecialType] = useState<SpecialType>(activity?.special?.type ?? null);

  const bleMinWeightUnit = multiUnitInput[0]?.unit?.type === "weight" ? (multiUnitInput[0]?.unit?.unit ?? "kg") : "kg";
  const [bleMinWeight, setBleMinWeight] = useState<string>(
    "" + (activity?.special?.minWeight ?? (bleMinWeightUnit === "kg" ? 10 : 22)),
  );
  let bleMinWeightError: string | null = null;
  const bleMinWeightNumber = stringToNumber(bleMinWeight, { type: "weight", unit: bleMinWeightUnit });
  if (bleMinWeightUnit === "kg" && (bleMinWeightNumber ?? 0) < 1) {
    bleMinWeightError = "Minimum weight must be at least 1 kg";
  } else if (bleMinWeightUnit === "lb" && (bleMinWeightNumber ?? 0) < 2) {
    bleMinWeightError = "Minimum weight must be at least 2 lb";
  }
  const bleMinWeightInputRef = useRef<InputWrapperRef>(undefined);
  // The tag group to alternate after each pull, by its key in the edited groups (an
  // existing group's key is its uuid); a removed group, or one with a single tag, is none
  const [alternateKey, setAlternateKey] = useState<string | null>(activity?.special?.alternateGroup ?? null);
  const alternatable = groupState.filter((g) => g.tags.length > 1);
  const alternateGroup = alternatable.find((g) => g.key === alternateKey) ?? null;
  const [alternateDialogVisible, setAlternateDialogVisible] = useState(false);
  const [specialMenuVisible, setSpecialMenuVisible] = useState(false);

  const specialIcon = (specialType: SpecialType) => {
    switch (specialType) {
      case "ble_scale":
        return "bluetooth";
    }
  };

  const saveActivity = () => {
    let newUnit: Unit;
    switch (unitMode) {
      case "yes_no":
        newUnit = { type: "none" };
        break;
      case "measurable":
        if (multiUnitInput.length === 1) {
          if (multiUnitInput[0].unit === null) {
            console.error("Error", "Single unit cannot be null");
            return;
          }
          newUnit = { type: "single", unit: multiUnitInput[0].unit };
        } else {
          if (multiUnitInput.findIndex((u) => u.unit === null) !== -1) {
            console.error("Error", "All value units must be non-empty");
            return;
          }
          // no nulls at this point
          newUnit = { type: "multiple", values: multiUnitInput as { name: string; unit: SubUnit }[] };
        }
        break;
      case null:
        console.error("Error", "Unit mode cannot be null");
        return;
    }

    const bleMinWeightNumber = stringToNumber(bleMinWeight, { type: "weight", unit: bleMinWeightUnit });
    if (bleMinWeightNumber === null) {
      console.error("Error", "Invalid minimum weight");
      return;
    }

    let savedUuid: string;
    if (activity === null) {
      const updatedActivity: NewActivity = {
        uuid: Crypto.randomUUID(),
        name: activityNameInput,
        description: activityDescriptionInput,
        unit: newUnit,
        color: selectedColor,
        dataPoints: [],
        tagGroups: [],
        stats: defaultStats(newUnit),
        calendars: [defaultCalendar(newUnit)],
        graphs: specialType === "ble_scale" ? defaultBleScaleGraphs(newUnit) : defaultGraphs(newUnit),
        dataFilter: defaultDataFilter(),
        special: specialType === "ble_scale" ? { type: "ble_scale", minWeight: bleMinWeightNumber } : null,
        locked: lockedInput,
      };
      createActivity(tabUuid ?? useStore.getState().currentTabUuid ?? "", updatedActivity);
      savedUuid = updatedActivity.uuid;
    } else {
      const updatedActivity: ActivityType = {
        ...activity,
        name: activityNameInput,
        description: activityDescriptionInput,
        color: selectedColor,
        special: specialType === "ble_scale" ? { type: "ble_scale", minWeight: bleMinWeightNumber } : null,
        locked: lockedInput,
        // don't update unit, it will be updated in the setUnit call
        // don't update tags, they will be updated in the setTags call
      };
      updateActivity(activity.uuid, updatedActivity);
      savedUuid = activity.uuid;
    }

    setTagGroups(savedUuid, groupState);
    if (specialType === "ble_scale") {
      // The alternated group by its uuid, which a new group only gets on saving: found by
      // its first tag, as tag names are unique within an activity
      const stored: ActivityType = useStore.getState().activities[savedUuid];
      const firstTag = alternateGroup?.tags[0]?.name;
      const group = stored.tagGroups.find((g) => g.tags.some((t) => t.name === firstTag));
      updateActivity(savedUuid, {
        ...stored,
        special: {
          type: "ble_scale",
          minWeight: bleMinWeightNumber,
          ...(group !== undefined ? { alternateGroup: group.uuid } : {}),
        },
      });
    }
    let unitMap;
    switch (newUnit.type) {
      case "none":
        unitMap = {};
        break;
      case "single":
        unitMap = {};
        break;
      case "multiple":
        unitMap = oldUnitMap.map((u) => ({ oldName: u.oldName, newName: multiUnitInput[u.newIndex].name }));
        break;
    }
    setUnit(savedUuid, newUnit, unitMap);
    navigation.reset({
      index: 0,
      routes: [{ name: "Activities" }, { name: "Activity", params: { activityUuid: savedUuid } }],
    });
  };

  const saveActivityWrapper = () => {
    // check for errors
    let hasError = false;
    if (activityNameError !== null) {
      activityNameInputRef?.current?.highlightError();
      hasError = true;
    }
    if (unitMode === null) {
      unitModeInputRef?.current?.highlightError();
      hasError = true;
    }
    if (unitMode === "measurable" && multiUnitInput.length === 1 && multiUnitInput[0].unitError !== null) {
      multiUnitInput[0].unitRef?.highlightError();
      hasError = true;
    }
    if (
      unitMode === "measurable" &&
      multiUnitInput.length > 1 &&
      multiUnitInput.find((e) => e.nameError !== null || e.unitError !== null) !== undefined
    ) {
      multiUnitInput.forEach((e, idx) => {
        if (e.nameError !== null) {
          multiUnitInput[idx].nameRef?.highlightError();
        }
        if (e.unitError !== null) {
          multiUnitInput[idx].unitRef?.highlightError();
        }
      });
      hasError = true;
    }
    if (specialType === "ble_scale" && bleMinWeightError !== null) {
      bleMinWeightInputRef?.current?.highlightError();
      hasError = true;
    }

    if (hasError) {
      setShowErrors(true);
      return;
    }

    // Merged groups may leave points with two tags of a group, and change what filters mean
    const tagChange =
      activity === null
        ? null
        : applyTagGroups(activity, groupState, { newUuid: Crypto.randomUUID, now: () => new Date().toISOString() });
    if (activity !== null && tagChange === null) {
      console.error("Tag names must be unique");
      return;
    }
    if (tagChange !== null && (tagChange.conflicts.length > 0 || tagChange.clearedFilters.length > 0)) {
      setPendingTagChange(tagChange);
      return;
    }
    checkDataLossAndSave();
  };

  const checkDataLossAndSave = () => {
    let dataLossAlert = (callback: () => void) => {
      Alert.alert("Warning", "Some numerical data may be lost.\n\nConsider backing up your data.", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          onPress: () => {
            callback();
          },
        },
      ]);
    };
    // data loss?
    if (activity !== null && activity.dataPoints.length > 0) {
      if (unitMode === "yes_no" && activity.unit.type !== "none") {
        dataLossAlert(saveActivity);
      } else if (unitMode === "measurable" && multiUnitInput.length === 1 && activity.unit.type === "multiple") {
        dataLossAlert(saveActivity);
      } else if (unitMode === "measurable" && multiUnitInput.length > 1 && activity.unit.type === "single") {
        if (oldUnitMap.findIndex((u) => u.oldName === null) === -1) {
          dataLossAlert(saveActivity);
        } else {
          saveActivity();
        }
      } else if (unitMode === "measurable" && multiUnitInput.length > 1 && activity.unit.type === "multiple") {
        let oldNames: any[] = oldUnitMap.map((u) => u.oldName);
        if (
          isSupersetOf(
            new Set(oldNames),
            new Set(activity.unit.values.map((u: { name: string; unit: SubUnit }) => u.name)),
          )
        ) {
          saveActivity();
        } else {
          dataLossAlert(saveActivity);
        }
      } else {
        saveActivity();
      }
    } else {
      saveActivity();
    }
  };

  React.useEffect(() => {
    navigation.setOptions({
      title: activity === null ? "New Activity" : activity.name,
      headerStyle: { backgroundColor: theme.header },
      headerTintColor: theme.onHeader,
      headerRight: () => (
        <ButtonRow>
          {
            <Button onPress={() => setSpecialMenuVisible(true)}>
              <MaterialCommunityIcons
                name={specialType ? (specialIcon(specialType) as any) : "star-outline"}
                size={24}
                color={theme.onHeader}
              />
            </Button>
          }
          <CheckButton onPress={saveActivityWrapper} color={theme.onHeader} />
        </ButtonRow>
      ),
    });
  }, [
    activityUuid,
    navigation,
    theme,
    activity,
    activityNameInput,
    activityDescriptionInput,
    singleUnitInput,
    selectedColor,
    groupState,
    multiUnitInput,
    unitMode,
    specialType,
    bleMinWeight,
    alternateKey,
    lockedInput,
  ]);

  const onUpdateTag = (action: "delete" | "update") => {
    let hasError = false;
    if (action !== "delete" && tagDialogNameError !== null) {
      tagDialogNameInputRef?.current?.highlightError();
      hasError = true;
    }
    if (hasError) {
      setShowTagDialogErrors(true);
      return;
    }

    const withoutTag = groupState.map((g) => ({ ...g, tags: g.tags.filter((t: SetTag) => t.name !== tagDialogName) }));
    if (action === "delete") {
      // A new tag (no name yet) was never added
      setGroupState(withoutTag);
    } else if (action === "update") {
      const old = tagState.find((t: SetTag) => t.name === tagDialogName);
      const tag: SetTag = { oldTagName: old?.oldTagName ?? null, name: tagDialogNameInput, color: tagDialogColorInput };
      const currentGroup = groupState.findIndex((g) => g.tags.some((t: SetTag) => t.name === tagDialogName));
      const alone = currentGroup !== -1 && groupState[currentGroup].tags.length === 1;
      if (old !== undefined && (currentGroup === tagDialogGroup || (alone && tagDialogGroup === -1))) {
        // Stays in place
        setGroupState(
          groupState.map((g) => ({ ...g, tags: g.tags.map((t: SetTag) => (t.name === tagDialogName ? tag : t)) })),
        );
      } else if (tagDialogGroup === -1) {
        const key = Crypto.randomUUID();
        setGroupState([...withoutTag, { key, uuid: null, tags: [tag] }]);
      } else {
        // Moved, or new: last in the chosen group
        setGroupState(withoutTag.map((g, i) => (i === tagDialogGroup ? { ...g, tags: [...g.tags, tag] } : g)));
      }
    }
    setTagDialogVisible(false);
    setShowTagDialogErrors(false);
  };

  const handleColorSelect = (colorIx: number) => {
    setSelectedColor(colorIx);
    setColorDialogVisible(false);
  };

  const setSpecialActivity = (specialType: SpecialType) => {
    setSpecialType(specialType);
    setUnitMode("measurable");
    // TODO: allow pounds
    setMultiUnitInput([
      { name: "Weight", unit: { type: "weight", unit: "kg" }, unitRef: null, nameRef: null },
      { name: "Time", unit: { type: "time", unit: "seconds" }, unitRef: null, nameRef: null },
    ]);
  };

  const editNoValue = () => (
    <Text style={{ color: theme.onSurfaceVariant, paddingBottom: 10 }}>
      e.g. Did you excercise? Did you play chess?
    </Text>
  );

  const editSingleValue = () => (
    <View style={{ gap: 10 }}>
      <Text style={{ color: theme.onSurfaceVariant }}>
        e.g. How many kilometers did you run? How many pull-ups did you do?
      </Text>
      <InputWrapper
        error={showErrors ? multiUnitInput[0].unitError : null}
        ref={(el) => (multiUnitInput[0].unitRef = el)}
      >
        <UnitEditor
          activityColor={selectedColor}
          unit={multiUnitInput[0].unit}
          onChange={(unit: SubUnit | null) => {
            setMultiUnitInput([{ ...multiUnitInput[0], unit: unit }]);
          }}
        />
      </InputWrapper>
      <View style={{ flex: 1, flexDirection: "row", justifyContent: "center" }}>
        <Button onPress={() => setMultiUnitInput([...multiUnitInput, emptyMultiUnit])}>
          <PlusIcon color={theme.onSurface} />
          <Text style={{ color: theme.onSurface }}>Add Unit</Text>
        </Button>
      </View>
    </View>
  );

  const editMultipleValues = () => (
    <View style={{ gap: 10 }}>
      <Text style={{ color: theme.onSurfaceVariant }}>
        e.g. How many kilometers did you run? How many pull-ups did you do?
      </Text>
      <View style={{ gap: 4 }}>
        {multiUnitInput.map((val, idx) => (
          <View key={idx} style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
            <InputWrapper
              error={showErrors ? multiUnitInput[idx].nameError : null}
              ref={(el) => (multiUnitInput[idx].nameRef = el)}
              containerStyle={{ flex: 1 }}
            >
              <TextField
                label="Name"
                value={val.name}
                containerStyle={{ flex: 1 }}
                onChangeText={(text) => {
                  // Update sub-unit name
                  const newVals = [...multiUnitInput];
                  newVals[idx].name = text;
                  setMultiUnitInput(newVals);
                }}
                activityColor={selectedColor}
              />
            </InputWrapper>
            <InputWrapper
              error={showErrors ? multiUnitInput[idx].unitError : null}
              ref={(el) => (multiUnitInput[idx].unitRef = el)}
              containerStyle={{ flex: 1 }}
            >
              <UnitEditor
                activityColor={selectedColor}
                unit={val.unit}
                onChange={(unit: SubUnit | null) => {
                  // Update unit
                  const newVals = [...multiUnitInput];
                  newVals[idx].unit = unit;
                  setMultiUnitInput(newVals);
                }}
              />
            </InputWrapper>
            <View style={{ paddingTop: 15 }}>
              <DeleteButton
                onPress={() => {
                  if (multiUnitInput.length >= 3) {
                    // Delete unit
                    const newVals = [...multiUnitInput];
                    newVals.splice(idx, 1);
                    setMultiUnitInput(newVals);

                    const newOldUnitMap = oldUnitMap
                      .filter((u) => u.newIndex !== idx)
                      .map((u) => (u.newIndex > idx ? { ...u, newIndex: u.newIndex - 1 } : u));
                    setOldUnitMap(newOldUnitMap);
                  } else {
                    setMultiUnitInput(multiUnitInput.slice(0, idx).concat(multiUnitInput.slice(idx + 1)));
                  }
                }}
                color={theme.onSurface}
              />
            </View>
          </View>
        ))}
        {multiUnitInput.length < 4 && (
          <View style={{ flex: 1, flexDirection: "row", justifyContent: "center" }}>
            <Button onPress={() => setMultiUnitInput([...multiUnitInput, emptyMultiUnit])}>
              <PlusIcon color={theme.onSurface} />
              <Text style={{ color: theme.onSurface }}>Add Unit</Text>
            </Button>
          </View>
        )}
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={100}>
      <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
      <View style={{ position: "absolute", top: 10, right: 0 }}>
        <Menu
          visible={specialMenuVisible}
          onDismiss={() => setSpecialMenuVisible(false)}
          anchor={<View style={{ width: 1, height: 1 }} />}
        >
          <Menu.Item
            onPress={() => {
              (setSpecialActivity(null), setSpecialMenuVisible(false));
            }}
            title="Normal"
          />
          <Menu.Item
            onPress={() => {
              (setSpecialActivity("ble_scale"), setSpecialMenuVisible(false));
            }}
            title={"BLE Scale"}
            trailingIcon={specialIcon("ble_scale") as any}
          />
        </Menu>
      </View>
      <ScrollView>
        <SafeAreaView edges={["left", "right", "bottom"]}>
          <View style={{ padding: 10, gap: 12 }}>
            <InputWrapper error={showErrors ? activityNameError : null} ref={activityNameInputRef}>
              <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 14 }}>
                <TextField
                  containerStyle={{ flex: 1 }}
                  label="Activity Name"
                  value={activityNameInput}
                  onChangeText={setActivityNameInput}
                  activityColor={selectedColor}
                />
                <ColorButton color={selectedColor} onPress={() => setColorDialogVisible(true)} />
              </View>
            </InputWrapper>

            <View>
              <TextInput
                placeholder="Description (optional)"
                placeholderTextColor={theme.onSurfaceVariant}
                value={activityDescriptionInput}
                onChangeText={setActivityDescriptionInput}
                multiline
                numberOfLines={Infinity}
                style={styles.descriptionInput}
              />
            </View>

            <View>
              <Text style={styles.header}>Tags:</Text>
              {groupState.length > 0 && (
                <Text style={{ color: theme.onSurfaceVariant, fontSize: 12, marginBottom: 6 }}>
                  Each row is a group. Tags in a group are mutually exclusive.
                </Text>
              )}
              {groupState.map((group, groupIndex) => (
                <DraggableItem
                  key={group.key}
                  handle
                  dragState={groupDragState}
                  index={groupIndex}
                  itemKey={group.key}
                  onMove={(from: number, to: number) => {
                    const groups = [...groupState];
                    const [moved] = groups.splice(from, 1);
                    groups.splice(to, 0, moved);
                    setGroupState(groups);
                  }}
                  itemHeight={GROUP_ROW_HEIGHT}
                  numberOfItems={groupState.length}
                >
                  {(dragGesture) => (
                    <View style={[styles.groupRow, { backgroundColor: theme.surface }]}>
                      <GestureDetector gesture={dragGesture}>
                        <View style={styles.groupHandle}>
                          <MaterialCommunityIcons name="drag" size={22} color={theme.onSurfaceVariant} />
                        </View>
                      </GestureDetector>
                      <TagRow
                        tags={group.tags}
                        onPressTag={(tag: SetTag) => {
                          setTagDialogVisible(true);
                          setTagDialogName(tag.name);
                          setTagDialogNameInput(tag.name);
                          setTagDialogColorInput(tag.color);
                          setTagDialogGroup(groupIndex);
                        }}
                        onAddTag={() => {
                          setTagDialogVisible(true);
                          setTagDialogName("");
                          setTagDialogNameInput("");
                          setTagDialogColorInput(Math.floor(Math.random() * palette.length));
                          setTagDialogGroup(groupIndex);
                        }}
                        onReorder={(tags: SetTag[]) =>
                          setGroupState(groupState.map((g) => (g.key === group.key ? { ...g, tags } : g)))
                        }
                        palette={palette}
                        theme={theme}
                      />
                    </View>
                  )}
                </DraggableItem>
              ))}
              <View style={{ flexDirection: "row" }}>
                <Pressable
                  onPress={() => {
                    setTagDialogVisible(true);
                    setTagDialogName("");
                    setTagDialogNameInput("");
                    setTagDialogColorInput(Math.floor(Math.random() * palette.length));
                    setTagDialogGroup(-1);
                  }}
                  android_ripple={{ foreground: true, color: theme.elevation3 }}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: theme.surface,
                      borderWidth: 1,
                      borderColor: theme.outline,
                      // The size of the groups' own "+", and the rows' gap above (a row is
                      // 44 high around a 32 high segment)
                      paddingHorizontal: 14,
                      paddingVertical: 5,
                      marginTop: groupState.length > 0 ? 6 : 0,
                    },
                  ]}
                >
                  <Text style={[styles.chipLabel, { color: theme.onSurfaceVariant }]}>+</Text>
                </Pressable>
              </View>
            </View>

            {specialType === "ble_scale" && (
              <View style={{ marginBottom: 20, gap: 10 }}>
                <SegmentedButtons
                  value={bleMinWeightUnit}
                  onValueChange={(value) => {
                    const conversionFactor =
                      value === "kg" && bleMinWeightUnit === "lb"
                        ? 0.453592
                        : value === "lb" && bleMinWeightUnit === "kg"
                          ? 2.20462
                          : 1;
                    setBleMinWeight((old: string) => "" + Math.round(Number(old) * conversionFactor));
                    setMultiUnitInput(
                      multiUnitInput.map((u, idx) =>
                        idx === 0
                          ? {
                              ...u,
                              unit: { type: "weight", unit: value as WeightUnit },
                            }
                          : u,
                      ),
                    );
                  }}
                  buttons={[
                    { value: "kg", label: "kg" },
                    { value: "lb", label: "lb" },
                  ]}
                />
                <InputWrapper error={showErrors ? bleMinWeightError : null} ref={bleMinWeightInputRef}>
                  <TextField
                    containerStyle={{ flex: 1 }}
                    label={`Minimum Weight (${bleMinWeightUnit})`}
                    value={bleMinWeight}
                    onChangeText={setBleMinWeight}
                    keyboardType="numeric"
                    activityColor={selectedColor}
                  />
                </InputWrapper>
                {alternatable.length > 0 && (
                  // negative margin cancels the form's padding, as for the Locked row
                  <View style={{ marginHorizontal: -10 }}>
                    <ListItem
                      title="Alternate tags after each pull"
                      description={
                        alternateGroup === null ? "Off" : alternateGroup.tags.map((t: SetTag) => t.name).join(" → ")
                      }
                      icon="swap-horizontal"
                      onPress={() =>
                        alternateGroup === null ? setAlternateDialogVisible(true) : setAlternateKey(null)
                      }
                      right={
                        <Switch
                          value={alternateGroup !== null}
                          onValueChange={(on) => (on ? setAlternateDialogVisible(true) : setAlternateKey(null))}
                        />
                      }
                    />
                  </View>
                )}
              </View>
            )}

            {specialType !== "ble_scale" && (
              <>
                <Text style={styles.header}>Activity type:</Text>
                <InputWrapper error={showErrors ? unitModeError : null} ref={unitModeInputRef}>
                  <SegmentedButtons
                    value={unitMode ?? ""}
                    onValueChange={(value) => setUnitMode(value as "yes_no" | "measurable" | null)} // TODO: fix this
                    buttons={[
                      { value: "yes_no", label: "Yes or No", icon: "checkbox-marked-outline" },
                      { value: "measurable", label: "Measurable", icon: "numeric" },
                    ]}
                  />
                </InputWrapper>
                <View>
                  {unitMode === null
                    ? null
                    : unitMode === "yes_no"
                      ? editNoValue()
                      : unitMode === "measurable"
                        ? multiUnitInput.length === 1
                          ? editSingleValue()
                          : editMultipleValues()
                        : null}
                </View>
              </>
            )}

            {/* negative margin cancels the form's padding, so the row lines up with the Settings rows */}
            <View style={{ marginHorizontal: -10 }}>
              <ListItem
                title="Locked"
                description="Require authentication to open this activity."
                icon="lock"
                onPress={() => setLockedInput(!lockedInput)}
                right={<Switch value={lockedInput} onValueChange={setLockedInput} />}
              />
              {lockedInput && <Hint hint="lock_activity" inline />}
            </View>
          </View>
        </SafeAreaView>
      </ScrollView>
      {/* Tag dialog */}
      <TagDialog
        visible={tagDialogVisible}
        onDismiss={() => {
          setTagDialogVisible(false);
          setShowTagDialogErrors(false);
        }}
        nameInput={tagDialogNameInput}
        onChangeName={setTagDialogNameInput}
        nameError={showTagDialogErrors ? tagDialogNameError : null}
        nameInputRef={tagDialogNameInputRef}
        color={tagDialogColorInput}
        onChangeColor={setTagDialogColorInput}
        onDelete={() => onUpdateTag("delete")}
        onUpdate={() => onUpdateTag("update")}
        groupLabels={groupState.map((g) => g.tags.map((t: SetTag) => t.name).join(" | "))}
        group={tagDialogGroup}
        onChangeGroup={setTagDialogGroup}
        palette={palette}
        theme={theme}
      />
      <SmallDialog visible={alternateDialogVisible} onDismiss={() => setAlternateDialogVisible(false)} theme={theme}>
        <Text style={styles.dialogTitle}>Alternate which tags?</Text>
        <Text style={styles.alternateHint}>After each pull, the selected tag moves on to the next one.</Text>
        <ScrollView style={{ marginHorizontal: -24 }}>
          {alternatable.map((group) => {
            const selected = alternateGroup?.key === group.key;
            return (
              <ListItem
                key={group.key}
                title={group.tags.map((t: SetTag) => t.name).join(" → ")}
                titleColor={selected ? theme.primary : theme.onSurface}
                right={<ListIcon name={selected ? "radiobox-marked" : "radiobox-blank"} />}
                onPress={() => {
                  setAlternateKey(group.key);
                  setAlternateDialogVisible(false);
                }}
              />
            );
          })}
        </ScrollView>
      </SmallDialog>
      <TagGroupsSaveDialog
        visible={pendingTagChange !== null}
        conflicts={pendingTagChange?.conflicts ?? []}
        clearedFilters={pendingTagChange?.clearedFilters ?? []}
        onShow={(conflict: TagConflict) => {
          if (activity === null) return;
          setPendingTagChange(null);
          // The points as they are saved now, with these tags still in separate groups
          navigation.navigate("ActivityData", {
            activityUuid: activity.uuid,
            filter: listFilterOf(
              { ...emptyPointFilter(), tagFilters: conflictFilter(conflict.tags, activity.tagGroups) },
              { type: "all" },
            ),
          });
        }}
        onCancel={() => setPendingTagChange(null)}
        onSave={() => {
          setPendingTagChange(null);
          checkDataLossAndSave();
        }}
        theme={theme}
      />
      {/* Color picker dialog */}
      <ColorPicker
        visible={colorDialogVisible}
        palette={palette}
        selectedColor={selectedColor}
        onSelect={handleColorSelect}
        onDismiss={() => setColorDialogVisible(false)}
        theme={theme}
      />
    </KeyboardAvoidingView>
  );
};

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    chip: {
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 6,
      marginRight: 8,
      marginBottom: 8,
      overflow: "hidden",
    },
    groupRow: {
      flexDirection: "row",
      alignItems: "center",
      height: GROUP_ROW_HEIGHT,
    },
    groupHandle: {
      height: GROUP_ROW_HEIGHT,
      justifyContent: "center",
      paddingRight: 6,
    },
    chipLabel: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      letterSpacing: 0.1,
    },
    content: {
      flex: 1,
      paddingHorizontal: 10,
    },
    header: {
      color: theme.onSurfaceVariant,
      fontSize: 16,
      marginBottom: 5,
    },
    dialogTitle: {
      color: theme.onSurface,
      fontSize: 22,
      marginBottom: 8,
    },
    alternateHint: {
      color: theme.onSurfaceVariant,
      fontSize: 13,
      marginBottom: 4,
    },
    descriptionInput: {
      color: theme.onSurface,
      borderColor: theme.outline,
      borderWidth: 1,
      borderRadius: 5,
      padding: 10,
    },
    colorButton: {
      borderWidth: 1,
      borderRadius: 8,
      padding: 0,
      justifyContent: "center",
      alignItems: "center",
      height: 48,
      width: 48,
    },
  });

export default withActivityLock(EditActivity);
