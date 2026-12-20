import React from "react";
import { Text, View, Alert } from "react-native";
import Menu from "../Components/Menu";
import useStore from "../Model/Store";
import { ActivityType, State, dayToISO } from "../Model/StoreTypes";
import * as D from "../Model/Date";
import ActivitySummary from "./ActivitySummary";
import type { Reveal } from "../Components/FilterActions";
import { useAppTheme } from "../Model/Theme";
import { SystemBars } from "../Components/SystemBars";
import Hint from "../Components/Hint";
import { activityCsv, csvFileName, fileSlug } from "../Model/Csv";
import { exportFile } from "../Model/BackupFormat";
import { appVersion, shareFile, shareJson } from "../Model/DataFiles";
import { version } from "../Model/Migrations";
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

  const exportActivityCsv = () =>
    shareFile(csvFileName(activity.name, dayToISO(D.today())), activityCsv(activity), "text/csv", "Export CSV");

  // The activity with its tab and the format notes, for an AI chat to read or edit
  const shareActivityJson = () => {
    const share = () => {
      const tabs = useStore.getState().tabs;
      const data = exportFile(tabs, [activity], null, version, appVersion);
      shareJson(`${fileSlug(activity.name)}-${dayToISO(D.today())}.json`, data, "Share JSON");
    };
    if (activity.locked) {
      Alert.alert(
        "Share a locked activity?",
        "The file holds all of this activity's data, readable by anyone it reaches.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Share", onPress: share },
        ],
      );
    } else {
      share();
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
          <Menu.Item
            onPress={() => {
              setMenuVisible(false);
              exportActivityCsv();
            }}
            leadingIcon="file-export"
            title="Export CSV"
          />
          <Menu.Item
            onPress={() => {
              setMenuVisible(false);
              shareActivityJson();
            }}
            leadingIcon="code-json"
            title="Share JSON"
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
