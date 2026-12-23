import type { ActivityTab, ActivityType, Tag } from "./StoreTypes";
import { keysBetween } from "./Order.ts";

/**
 * Converts state from the nested shape (tabs holding arrays of activities, addressed by
 * position) to the normalised one (tabs and activities by uuid, positions as fractional
 * keys). Used by the store migration, which also runs on imported backups.
 *
 * Every tab, activity, data point and tag ends up with a uuid unique across all of them:
 * missing ones are generated, and repeated ones (such as data points copied by duplicating
 * an activity before copies got new uuids) are replaced, keeping the first. Tag names are
 * made unique within each activity, keeping the first tag of a name.
 */
export const normalizeLegacyState = (persisted: any, newUuid: () => string): any => {
  const seen = new Set<string>();
  const unique = (uuid: unknown): string => {
    let result = typeof uuid === "string" && uuid !== "" && !seen.has(uuid) ? uuid : newUuid();
    while (seen.has(result)) result = newUuid();
    seen.add(result);
    return result;
  };

  const { activities: legacyTabs, currentTabId, ...rest } = persisted;
  const sourceTabs: any[] =
    Array.isArray(legacyTabs) && legacyTabs.length > 0 ? legacyTabs : [{ tabName: "Activities", activities: [] }];

  const tabOrders = keysBetween(null, null, sourceTabs.length);
  const tabs: ActivityTab[] = [];
  const activities: Record<string, ActivityType> = {};

  sourceTabs.forEach((legacyTab, tabIndex) => {
    const tab: ActivityTab = {
      uuid: unique(legacyTab.uuid),
      name: legacyTab.tabName ?? legacyTab.name ?? "Activities",
      layout: "list",
      order: tabOrders[tabIndex],
    };
    tabs.push(tab);

    const legacyActivities: any[] = legacyTab.activities ?? [];
    const orders = keysBetween(null, null, legacyActivities.length);
    legacyActivities.forEach((legacyActivity, activityIndex) => {
      const tagNames = new Set<string>();
      const tags: Tag[] = [];
      for (const tag of legacyActivity.tags ?? []) {
        if (tagNames.has(tag.name)) continue;
        tagNames.add(tag.name);
        tags.push({ uuid: unique(tag.uuid), name: tag.name, color: tag.color });
      }
      const activity: ActivityType = {
        ...legacyActivity,
        uuid: unique(legacyActivity.uuid),
        tags,
        dataPoints: (legacyActivity.dataPoints ?? []).map((dp: any) => ({ ...dp, uuid: unique(dp.uuid) })),
        tabUuid: tab.uuid,
        order: orders[activityIndex],
      };
      activities[activity.uuid] = activity;
    });
  });

  return {
    ...rest,
    tabs,
    activities,
    currentTabUuid: tabs[currentTabId]?.uuid ?? tabs[0].uuid,
    deletedTabs: persisted.deletedTabs ?? [],
    deletedActivities: persisted.deletedActivities ?? [],
    deletedDataPoints: persisted.deletedDataPoints ?? [],
    deletedTags: persisted.deletedTags ?? [],
  };
};
