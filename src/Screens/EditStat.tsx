import React from "react";
import { KeyboardAvoidingView, ScrollView, Text, ToastAndroid, View } from "react-native";
import useStore from "../Model/Store";
import {
  ActivityType,
  DataFilter,
  Stat,
  StatFilter,
  StatValue,
  unaryStatValues,
  numericStatValues,
  State,
  defaultDataFilter,
} from "../Model/StoreTypes";
import { valueToLabel } from "../Model/Activity";
import { emptyPointFilter, pointFilterOf } from "../Model/Filter";
import FilterEditor from "../Components/FilterEditor";
import FilterActions from "../Components/FilterActions";
import SubUnitMenu from "../Components/SubUnitMenu";
import DropdownMenu from "../Components/DropdownMenu";
import StatView from "../Components/StatView";
import TextField from "../Components/TextField";
import { useAppTheme } from "../Model/Theme";
import { SafeAreaView } from "react-native-safe-area-context";
import { SystemBars } from "../Components/SystemBars";
import { ButtonRow, CheckButton, CopyButton, DeleteButton } from "../Components/Element";
import { withActivityLock } from "../Components/LockedActivity";
import { newUuid } from "../Model/Uuid";

const EditStat = ({ navigation, route }: { navigation: any; route: any }) => {
  const { activityUuid, statId } = route.params;
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);
  const stat = activity.stats[statId];
  const theme = useAppTheme(activity.color);
  const cloneActivityStat = useStore((state: any) => state.cloneActivityStat);
  const setActivityStat = useStore((state: any) => state.setActivityStat);
  const deleteActivityStat = useStore((state: any) => state.deleteActivityStat);

  const subUnitNames = activity.unit.type === "multiple" ? activity.unit.values.map((u) => u.name) : null;

  // Initialize state based on the provided stat or defaults
  const [inputLabel, setInputLabel] = React.useState<string>(stat?.label || "New Stat");
  const [inputValue, setInputValue] = React.useState<StatValue | null>(stat?.value || "mean");
  const [inputSubUnit, setInputSubUnit] = React.useState<string | null>(
    stat?.subUnit || (activity.unit.type === "multiple" ? activity.unit.values[0].name : null),
  );
  // Edited as a whole data filter, of which the stat keeps its points and period
  const filterInput = (filter: StatFilter): DataFilter => ({ ...defaultDataFilter(), ...filter });
  const newStatFilter = (): StatFilter => ({
    ...emptyPointFilter(),
    period: { type: "relative", unit: "day", from: 0, to: 0 },
  });
  const [inputFilter, setInputFilter] = React.useState<DataFilter>(filterInput(stat?.filter ?? newStatFilter()));
  // Remounts the filter editor, so that its typed bounds reload
  const [filterKey, setFilterKey] = React.useState(0);
  // For a stat that isn't there (yet): kept across renders
  const [fallbackUuid] = React.useState(newUuid);
  const [subUnitMenuVisible, setSubUnitMenuVisible] = React.useState(false);
  const [valueMenuVisible, setValueMenuVisible] = React.useState(false);

  // Update state when stat prop changes
  React.useEffect(() => {
    if (stat) {
      setInputLabel(stat.label);
      setInputValue(stat.value);
      setInputSubUnit(stat.subUnit);
      setInputFilter(filterInput(stat.filter));
    } else {
      setInputLabel("New Stat");
      setInputValue("mean");
      setInputSubUnit(activity.unit.type === "multiple" ? activity.unit.values[0].name : null);
      setInputFilter(filterInput(newStatFilter()));
    }
    setFilterKey((key) => key + 1);
  }, [stat, activity.unit]);

  // Value to display in dialog
  const statFilter: StatFilter = { ...pointFilterOf(inputFilter), period: inputFilter.period };
  const dialogStat: Stat | null =
    inputValue !== null
      ? {
          uuid: stat?.uuid ?? fallbackUuid,
          label: inputLabel,
          value: inputValue,
          subUnit: inputSubUnit,
          filter: statFilter,
        }
      : null;

  const handleApply = () => {
    if (dialogStat !== null) {
      setActivityStat(activityUuid, statId, dialogStat);
    }
    navigation.goBack();
  };

  // Saves the edits, as duplicating a data point does, then places a copy right after the
  // stat; the copy opens in this screen's place, so Back goes to the activity
  const handleDuplicate = () => {
    if (statId === null || dialogStat === null) return;
    setActivityStat(activityUuid, statId, dialogStat);
    cloneActivityStat(activityUuid, statId);
    ToastAndroid.show("Stat duplicated", ToastAndroid.SHORT);
    navigation.replace("EditStat", { activityUuid, statId: statId + 1 });
  };

  const handleDelete = () => {
    if (statId !== null) {
      deleteActivityStat(activityUuid, statId);
      ToastAndroid.show("Stat deleted", ToastAndroid.SHORT);
    }
    navigation.goBack();
  };

  const statValues = (activity.unit.type === "none" ? unaryStatValues : numericStatValues).map((v: StatValue) => ({
    key: v,
    label: valueToLabel(v),
  }));

  React.useEffect(() => {
    navigation.setOptions({
      headerStyle: { backgroundColor: theme.header },
      headerTintColor: theme.onHeader,
      headerRight: () => (
        <ButtonRow>
          <CheckButton onPress={handleApply} color={theme.onHeader} />
          <CopyButton onPress={handleDuplicate} color={theme.onHeader} />
          {activity.stats.length > 1 && <DeleteButton onPress={handleDelete} color={theme.onHeader} />}
        </ButtonRow>
      ),
    });
  }, [activityUuid, dialogStat, navigation, theme, activity]);

  return (
    // Edge to edge, the window doesn't shrink for the keyboard: make room for it here, as
    // the data point editor does, so the note search and value bounds stay visible
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={100}>
      <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <SafeAreaView edges={["left", "right", "bottom"]}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "center",
              elevation: 2,
              backgroundColor: theme.elevation1,
              marginBottom: 10,
              marginHorizontal: 4,
            }}
          >
            {dialogStat && <StatView stat={dialogStat} activity={activity} />}
          </View>

          <TextField
            label="Label"
            activityColor={activity.color}
            value={inputLabel}
            onChangeText={setInputLabel}
            containerStyle={{ flex: 1, margin: 10 }}
          />

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              justifyContent: "center",
              marginVertical: 5,
            }}
          >
            {/* SubUnit menu */}
            <SubUnitMenu
              subUnitNames={subUnitNames}
              subUnitName={inputSubUnit}
              setSubUnitName={(name) => setInputSubUnit(name)}
              menuVisible={subUnitMenuVisible}
              setMenuVisible={setSubUnitMenuVisible}
              theme={theme}
            />

            {/* Value */}
            <DropdownMenu
              options={statValues}
              selectedKey={inputValue || ""}
              onSelect={(key: string) => setInputValue(key as StatValue)}
              visible={valueMenuVisible}
              setVisible={setValueMenuVisible}
              label="Value"
              theme={theme}
            />
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 4 }}>
            <Text style={{ flex: 1, color: theme.onSurface, fontSize: 16 }}>Filter</Text>
            <FilterActions
              activity={activity}
              navigation={navigation}
              source="stat"
              filter={statFilter}
              subUnit={inputSubUnit}
              color={theme.onSurfaceVariant}
            />
          </View>
          <View style={{ gap: 10, paddingHorizontal: 10, paddingBottom: 10 }}>
            <FilterEditor
              key={filterKey}
              activity={activity}
              value={inputFilter}
              onChange={setInputFilter}
              showPeriod
            />
          </View>
        </SafeAreaView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default withActivityLock(EditStat);
