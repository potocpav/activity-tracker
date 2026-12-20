import React from "react";
import { Text, View, Alert } from "react-native";
import Menu from "../Components/Menu";
import useStore from "../Model/Store";
import { DataPoint, ActivityType, Tag, State, dayToISO } from "../Model/StoreTypes";
import * as D from "../Model/Date";
import ActivitySummary from "./ActivitySummary";
import { allTags } from "../Model/Tags";
import type { Reveal } from "../Components/FilterActions";
import { File, Paths, EncodingType } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useAppTheme } from "../Model/Theme";
import { SystemBars } from "../Components/SystemBars";
import Hint from "../Components/Hint";
import DraftNotes from "../Components/DraftNotes";
import { BleScaleIcon, ButtonRow, DotsIconButton, EditIconButton, PlusIconButton, Button } from "../Components/Element";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useToday } from "../Model/useToday";
import { withActivityLock } from "../Components/LockedActivity";

type ActivityProps = {
  navigation: any;
  route: any;
};

const Activity: React.FC<ActivityProps> = ({ navigation, route }) => {
  const { activityUuid, reveal } = route.params;
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);

  return activity ? (
    <ActivityInner activity={activity} activityUuid={activityUuid} navigation={navigation} reveal={reveal} />
  ) : (
    <Text></Text>
  );
};

const renderCsv = (data: (string | number | null)[][]) => {
  return data
    .map((row) => {
      let rowStr = "";
      row.forEach((cell, ix) => {
        if (typeof cell === "string") {
          const escaped = cell.replace(/"/g, '""');
          rowStr += `"${escaped}"`;
        } else if (typeof cell === "number") {
          rowStr += cell.toString(); // no quoting for numbers
        } else if (cell === null) {
          // null is empty cell
        }
        if (ix < row.length - 1) {
          rowStr += ",";
        }
      });
      return rowStr;
    })
    .join("\r\n");
};

const ActivityInner: React.FC<{
  activity: ActivityType;
  activityUuid: string;
  navigation: any;
  reveal: Reveal | undefined;
}> = ({ activity, activityUuid, navigation, reveal }) => {
  const theme = useAppTheme(activity.color);
  const [menuVisible, setMenuVisible] = React.useState(false);
  const duplicateActivity = useStore((state: any) => state.duplicateActivity);
  const deleteActivity = useStore((state: any) => state.deleteActivity);
  const dismissHint = useStore((state: any) => state.dismissHint);
  const today = dayToISO(useToday());

  const deleteActivityWrapper = () => {
    Alert.alert(
      `Delete "${activity.name}"`,
      "Are you sure you want to delete this activity? This action cannot be undone.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            deleteActivity(activityUuid);
            navigation.reset({
              index: 0,
              routes: [{ name: "Activities" }],
            });
          },
        },
      ],
    );
  };

  const exportActivityCsv = async () => {
    const valueNames = (() => {
      switch (activity.unit.type) {
        case "none":
          return [];
        case "single":
          // TODO: add unit name
          return ["Value"];
        case "multiple":
          return activity.unit.values.map((u) => u.name);
      }
    })();
    const tagNames = allTags(activity.tagGroups).map((t: Tag) => t.name);
    const headerRow = ["Date", ...valueNames, ...tagNames];
    const dataRows = activity.dataPoints.map((dp: DataPoint) => {
      const values = (() => {
        switch (activity.unit.type) {
          case "none":
            return [];
          case "single":
            return [typeof dp.value === "number" ? dp.value : null];
          case "multiple":
            return activity.unit.values.map((u) =>
              typeof dp.value === "object" ? ((dp.value as any)[u.name] ?? null) : null,
            );
        }
      })();
      const tags = (() => {
        return allTags(activity.tagGroups).map((t: Tag) => ((dp.tags ?? []).includes(t.name) ? 1 : null));
      })();
      return [dp.date, ...values, ...tags];
    });
    const csv = renderCsv([headerRow, ...dataRows]);

    // save to file and share
    const file = new File(Paths.cache, `activity-${dayToISO(D.today())}.csv`);

    try {
      if (file.exists) {
        file.delete();
      }
      file.create(); // can throw an error if the file already exists or no permission to create it
      file.write(csv, { encoding: EncodingType.UTF8 });

      await Sharing.shareAsync(file.uri, {
        dialogTitle: "Export Activity",
        mimeType: "text/csv",
      });
    } catch (error) {
      console.error(error);
    }
  };

  React.useEffect(() => {
    navigation.setOptions({
      title: activity.name,
      headerStyle: { backgroundColor: theme.header },
      headerTintColor: theme.onHeader,
      headerRight: () => (
        <ButtonRow>
          {(() => {
            switch (activity.special?.type ?? null) {
              case "ble_scale":
                return (
                  <Button
                    onPress={() => {
                      dismissHint("add_data_point");
                      navigation.navigate("BleScaleInput", { activityUuid });
                    }}
                  >
                    <BleScaleIcon color={theme.onHeader} />
                  </Button>
                );
              case null:
                return (
                  <PlusIconButton
                    onPress={() => {
                      dismissHint("add_data_point");
                      navigation.navigate("EditDataPoint", {
                        activityUuid,
                        inputData: { type: "new", dataPoint: { date: today } },
                      });
                    }}
                    color={theme.onHeader}
                  />
                );
            }
          })()}
          <Button onPress={() => navigation.navigate("ActivityData", { activityUuid })}>
            <MaterialCommunityIcons name="text" size={24} color={theme.onHeader} />
          </Button>
          <DotsIconButton onPress={() => setMenuVisible(!menuVisible)} color={theme.onHeader} />
        </ButtonRow>
      ),
    });
  }, [navigation, theme, menuVisible, activity, today]);

  return (
    <View style={{ flex: 1 }}>
      <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
      <View style={{ position: "absolute", top: 10, right: 0 }}>
        <Menu
          visible={menuVisible}
          onDismiss={() => setMenuVisible(false)}
          anchor={<View style={{ width: 1, height: 1 }} />}
        >
          <Menu.Item
            onPress={() => {
              setMenuVisible(false);
              navigation.navigate("EditActivity", { activityUuid });
            }}
            leadingIcon="pencil"
            title="Edit"
          />
          <Menu.Item
            onPress={() => {
              setMenuVisible(false);
              exportActivityCsv();
            }}
            leadingIcon="file-export"
            title="Export"
          />
          <Menu.Item
            onPress={() => {
              setMenuVisible(false);
              duplicateActivity(activityUuid);
              navigation.reset({ index: 0, routes: [{ name: "Activities" }] });
            }}
            leadingIcon="content-copy"
            title="Duplicate"
          />
          <Menu.Item
            onPress={() => {
              setMenuVisible(false);
              deleteActivityWrapper();
            }}
            leadingIcon="delete"
            title="Delete"
          />
        </Menu>
      </View>
      <DraftNotes activity={activity} navigation={navigation} theme={theme} />
      {activity.dataPoints.length === 0 && <Hint hint="add_data_point" />}
      <ActivitySummary
        activityUuid={activityUuid}
        navigation={navigation}
        reveal={reveal}
        onRevealed={() => navigation.setParams({ reveal: undefined })}
      />
    </View>
  );
};

export default withActivityLock(Activity);
