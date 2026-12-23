import React, { useState } from "react";
import { StyleSheet, Text, View, ToastAndroid } from "react-native";
import useStore from "../../Model/Store";
import { ActivityType, StatValue, State } from "../../Model/StoreTypes";
import { FilterButton } from "../FilterLabel";
import { isPointFilterActive } from "../../Model/Filter";
import Calendar from "../Calendar";
import ValueMenu from "../ValueMenu";
import SubUnitMenu from "../SubUnitMenu";
import { useAppTheme, useThemePalette } from "../../Model/Theme";
import { ColorLegend, ColoringButton } from "../TagColoring";
import Hint from "../Hint";
import RenameDialog from "../RenameDialog";
import { Button, CopyButton } from "../Element";

type ActivityCalendarProps = {
  navigation: any;
  activityUuid: string;
  calendarIndex: number;
};

const ActivityCalendar = ({ navigation, activityUuid, calendarIndex }: ActivityCalendarProps) => {
  const activity = useStore((state: State) => state.activities[activityUuid]);
  const calendar = activity.calendars[calendarIndex];
  const theme = useAppTheme(activity.color);

  const setActivityCalendar = useStore((state: any) => state.setActivityCalendar);
  const cloneActivityCalendar = useStore((state: any) => state.cloneActivityCalendar);
  const deleteActivityCalendar = useStore((state: any) => state.deleteActivityCalendar);
  const dismissHint = useStore((state: any) => state.dismissHint);
  const styles = getStyles(theme);

  const [valueMenuVisible, setValueMenuVisible] = useState(false);
  const [subUnitMenuVisible, setSubUnitMenuVisible] = useState(false);

  const [calendarDialogVisible, setCalendarDialogVisible] = useState(false);
  const [calendarDialogNameInput, setCalendarDialogNameInput] = useState(calendar.label);

  const subUnitNames = activity.unit.type === "multiple" ? activity.unit.values.map((u) => u.name) : null;
  const palette = useThemePalette();
  const colorGroup = activity.tagGroups.find((group) => group.uuid === calendar.colorGroup) ?? null;

  if (!activity) {
    return <Text>Activity not found</Text>;
  }

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <Button
          onPress={() => {
            setCalendarDialogVisible(true);
            dismissHint("rename_calendar");
          }}
        >
          <Text style={styles.headerText}>{calendar.label}</Text>
        </Button>
        <CopyButton
          onPress={() => {
            cloneActivityCalendar(activityUuid, calendarIndex);
            ToastAndroid.show("Calendar duplicated", ToastAndroid.SHORT);
          }}
          color={theme.onSurfaceVariant}
        />
      </View>
      <View style={{ marginVertical: 5 }}>
        {calendarIndex === 0 && activity.dataPoints.length > 20 && <Hint hint="rename_calendar" />}
        <Calendar navigation={navigation} activityUuid={activityUuid} calendarIndex={calendarIndex} />
      </View>
      {colorGroup !== null && <ColorLegend group={colorGroup} palette={palette} theme={theme} />}
      {calendarIndex === 0 && activity.dataPoints.length > 0 && <Hint hint="calendar_introduction" />}
      {calendarIndex === 0 && activity.unit.type === "none" && activity.dataPoints.length > 10 && (
        <Hint hint="quick_check_daily_activity" />
      )}
      <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center" }}>
        <FilterButton
          active={isPointFilterActive(calendar.filter)}
          theme={theme}
          onPress={() =>
            navigation.navigate("EditFilter", { activityUuid, target: { type: "calendar", index: calendarIndex } })
          }
        />
        {activity.tagGroups.length > 0 && (
          <ColoringButton
            groups={activity.tagGroups}
            colorGroup={calendar.colorGroup}
            onChange={(colorGroup) => setActivityCalendar(activityUuid, calendarIndex, { ...calendar, colorGroup })}
            theme={theme}
          />
        )}
        {/* SubUnit menu */}
        <SubUnitMenu
          subUnitNames={subUnitNames}
          subUnitName={calendar.subUnit}
          setSubUnitName={(name) => setActivityCalendar(activityUuid, calendarIndex, { ...calendar, subUnit: name })}
          menuVisible={subUnitMenuVisible}
          setMenuVisible={setSubUnitMenuVisible}
          theme={theme}
        />
        {activity.unit !== null && (
          <ValueMenu
            value={calendar.value}
            onChange={(v: StatValue) => setActivityCalendar(activityUuid, calendarIndex, { ...calendar, value: v })}
            menuVisible={valueMenuVisible}
            setMenuVisible={setValueMenuVisible}
            theme={theme}
            valueList={["n_points", "sum", "mean", "max", "min", "last"]}
          />
        )}
      </View>
      <RenameDialog
        visible={calendarDialogVisible}
        onDismiss={() => setCalendarDialogVisible(false)}
        label="Calendar Name"
        nameInput={calendarDialogNameInput}
        onChangeName={setCalendarDialogNameInput}
        onDelete={
          activity.calendars.length > 1
            ? () => {
                deleteActivityCalendar(activityUuid, calendarIndex);
                setCalendarDialogVisible(false);
                ToastAndroid.show("Calendar deleted", ToastAndroid.SHORT);
              }
            : undefined
        }
        onConfirm={() => {
          setActivityCalendar(activityUuid, calendarIndex, { ...calendar, label: calendarDialogNameInput });
          setCalendarDialogVisible(false);
        }}
        theme={theme}
      />
    </View>
  );
};

const getStyles = (theme: any) =>
  StyleSheet.create({
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    container: {
      flex: 1,
      marginVertical: 15,
      paddingHorizontal: 4,
    },
    headerText: {
      fontSize: 16,
      color: theme.onSurface,
    },
  });

export default ActivityCalendar;
