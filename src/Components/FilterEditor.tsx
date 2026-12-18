import React, { Fragment } from "react";
import { Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  ActivityType,
  DataFilter,
  ISODate,
  SortDirection,
  StatPeriod,
  SubUnit,
  TagFilter,
  ValueConstraint,
  allStatPeriods,
  dayFromISO,
} from "../Model/StoreTypes";
import { formatDate, periodToLabel } from "../Model/Activity";
import { numberToString, renderUnit, stringToNumber } from "../Model/Unit";
import DropdownMenu from "./DropdownMenu";
import TagGroupSelector from "./TagGroupSelector";
import { ValueEditor } from "./UnitView";
import { Button, CloseButton, Divider, Switch } from "./Element";
import TextField from "./TextField";
import { ListItem } from "./List";
import { useAppTheme, useThemePalette } from "../Model/Theme";

/** The values a filter can bound, one entry per sub-unit; empty for a valueless activity */
type FilterSubUnit = { name: string | null; unit: SubUnit };

/** Bounds as they are being typed, keyed by sub-unit name ("" for a single-valued activity) */
type Bounds = Record<string, { min: string; max: string }>;

const boundsKey = (subUnitName: string | null): string => subUnitName ?? "";

/** A bound the user has not filled in, or has left unparseable, is simply no bound */
const parseBound = (text: string, unit: SubUnit): number | null => {
  const value = stringToNumber(text, unit);
  return value === null || isNaN(value) ? null : value;
};

export const filterSubUnits = (activity: ActivityType): FilterSubUnit[] =>
  activity.unit.type === "multiple"
    ? activity.unit.values
    : activity.unit.type === "single"
      ? [{ name: null, unit: activity.unit.unit }]
      : [];

export const Section = ({
  title,
  flush = false,
  right,
  children,
}: {
  title: string;
  // Set where the rows bring their own padding, as `ListItem` does
  flush?: boolean;
  right?: React.ReactNode;
  children: React.ReactNode;
}) => {
  const theme = useAppTheme();
  return (
    <View
      style={{
        backgroundColor: theme.elevation1,
        borderRadius: 15,
        paddingVertical: 12,
        gap: 10,
        elevation: 1,
        // The black theme has no tint to set a section apart from the background, so it
        // gets an outline instead.
        borderWidth: theme.black ? 1 : 0,
        borderColor: theme.outlineVariant,
      }}
    >
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 20 }}>
          <Text style={{ flex: 1, color: theme.onSurfaceVariant, fontSize: 14 }}>{title}</Text>
          {right}
        </View>
        <Divider />
      </View>
      <View style={{ gap: 10, paddingHorizontal: flush ? 0 : 16 }}>{children}</View>
    </View>
  );
};

/**
 * Edits a filter: the sort order and period where `showSort` / `showPeriod` ask for them,
 * then tags, value bounds and notes. The filter is a whole `DataFilter`; callers that keep
 * less (a graph's or a stat's) pick out their part. Bound texts are kept as typed, so
 * remount it (change its `key`) to load a different filter.
 */
const FilterEditor = ({
  activity,
  value,
  onChange,
  showSort = false,
  showPeriod = false,
  day,
}: {
  activity: ActivityType;
  value: DataFilter;
  onChange: (filter: DataFilter) => void;
  showSort?: boolean;
  showPeriod?: boolean;
  // The data list pinned to one day, which the period does not apply to
  day?: ISODate;
}) => {
  const theme = useAppTheme(activity.color);
  const subUnits = filterSubUnits(activity);

  const [bounds, setBounds] = React.useState<Bounds>(() =>
    Object.fromEntries(
      subUnits.map((subUnit) => {
        const constraint = value.valueConstraints.find((c) => c.subUnit === subUnit.name);
        return [
          boundsKey(subUnit.name),
          {
            min: numberToString(constraint?.min ?? null, subUnit.unit),
            max: numberToString(constraint?.max ?? null, subUnit.unit),
          },
        ];
      }),
    ),
  );
  const palette = useThemePalette();
  const [periodMenuVisible, setPeriodMenuVisible] = React.useState(false);
  const [sortMenuVisible, setSortMenuVisible] = React.useState(false);

  const setBound = (subUnitName: string | null, end: "min" | "max", text: string) => {
    const next: Bounds = { ...bounds, [boundsKey(subUnitName)]: { ...bounds[boundsKey(subUnitName)], [end]: text } };
    setBounds(next);
    const valueConstraints: ValueConstraint[] = subUnits
      .map((subUnit) => ({
        subUnit: subUnit.name,
        min: parseBound(next[boundsKey(subUnit.name)].min, subUnit.unit),
        max: parseBound(next[boundsKey(subUnit.name)].max, subUnit.unit),
      }))
      .filter((c: ValueConstraint) => c.min !== null || c.max !== null);
    onChange({ ...value, valueConstraints });
  };

  // Sorting by value needs a value to sort on, so a valueless activity only sorts by date
  const sortOptions = [
    { key: "date", label: "Date" },
    ...subUnits.map((subUnit: FilterSubUnit) => ({
      key: boundsKey(subUnit.name),
      label: subUnit.name ?? "Value",
    })),
  ];
  const selectedSortKey = value.sort.key === "date" ? "date" : boundsKey(value.sort.subUnit);
  const sortDirectionLabel =
    value.sort.direction === "descending"
      ? value.sort.key === "date"
        ? "Newest"
        : "Highest"
      : value.sort.key === "date"
        ? "Oldest"
        : "Lowest";

  const onSelectSort = (key: string) =>
    onChange({
      ...value,
      sort:
        key === "date"
          ? { ...value.sort, key: "date", subUnit: null }
          : {
              ...value.sort,
              key: "value",
              subUnit: subUnits.find((s: FilterSubUnit) => boundsKey(s.name) === key)?.name ?? null,
            },
    });

  const toggleSortDirection = () =>
    onChange({
      ...value,
      sort: {
        ...value.sort,
        direction: (value.sort.direction === "descending" ? "ascending" : "descending") as SortDirection,
      },
    });

  const boundRow = (subUnit: FilterSubUnit, end: "min" | "max") => {
    const text = bounds[boundsKey(subUnit.name)][end];
    const min = parseBound(bounds[boundsKey(subUnit.name)].min, subUnit.unit);
    const max = parseBound(bounds[boundsKey(subUnit.name)].max, subUnit.unit);
    // Crossed bounds match nothing; say so rather than quietly showing nothing
    const error = min !== null && max !== null && min > max ? "No value can satisfy both bounds" : null;
    return (
      <ValueEditor
        unit={subUnit.unit}
        label={end === "min" ? "At least (≥)" : "At most (≤)"}
        value={text}
        error={error}
        activityColor={activity.color}
        onChange={(text: string) => setBound(subUnit.name, end, text)}
      />
    );
  };

  return (
    <Fragment>
      {showSort && (
        <Section title="Sort by">
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            {subUnits.length > 0 && (
              <DropdownMenu
                options={sortOptions}
                selectedKey={selectedSortKey}
                onSelect={onSelectSort}
                visible={sortMenuVisible}
                setVisible={setSortMenuVisible}
                label="Sort by"
                theme={theme}
              />
            )}
            <Button onPress={toggleSortDirection}>
              <MaterialCommunityIcons
                name={value.sort.direction === "descending" ? "sort-descending" : "sort-ascending"}
                size={20}
                color={theme.onSurfaceVariant}
              />
              <Text style={{ color: theme.onSurfaceVariant }}>{sortDirectionLabel}</Text>
            </Button>
          </View>
        </Section>
      )}

      {showPeriod && (
        <Section title="Date">
          <DropdownMenu
            options={allStatPeriods.map((p: StatPeriod) => ({ key: p, label: periodToLabel(p) }))}
            selectedKey={value.period}
            onSelect={(key: string) => onChange({ ...value, period: key as StatPeriod })}
            visible={periodMenuVisible}
            setVisible={setPeriodMenuVisible}
            label="Period"
            theme={theme}
          />
          {day !== undefined && (
            <Text style={{ color: theme.onSurfaceVariant, fontSize: 12 }}>
              The list is pinned to {formatDate(dayFromISO(day))}, so the period is not applied to it.
            </Text>
          )}
        </Section>
      )}

      {activity.tagGroups.length > 0 && (
        <Section title="Tags">
          <TagGroupSelector
            mode="multi"
            groups={activity.tagGroups}
            filters={value.tagFilters}
            onChange={(tagFilters: TagFilter[]) => onChange({ ...value, tagFilters })}
            palette={palette}
            theme={theme}
          />
        </Section>
      )}

      {subUnits.map((subUnit: FilterSubUnit) => (
        <Section
          key={boundsKey(subUnit.name)}
          title={subUnit.name === null ? renderUnit(subUnit.unit) : `${subUnit.name} — ${renderUnit(subUnit.unit)}`}
        >
          {boundRow(subUnit, "min")}
          {boundRow(subUnit, "max")}
        </Section>
      ))}

      <Section title="Notes" flush>
        <ListItem
          title="Note present"
          icon="note-text-outline"
          onPress={() => onChange({ ...value, onlyWithNote: !value.onlyWithNote })}
          right={
            <Switch value={value.onlyWithNote} onValueChange={(onlyWithNote) => onChange({ ...value, onlyWithNote })} />
          }
        />
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, paddingHorizontal: 16 }}>
          <TextField
            label="Search notes"
            value={value.noteSearch}
            onChangeText={(noteSearch: string) => onChange({ ...value, noteSearch })}
            autoCapitalize="none"
            autoCorrect={false}
            activityColor={activity.color}
            containerStyle={{ flex: 1 }}
          />
          {value.noteSearch !== "" && (
            <CloseButton onPress={() => onChange({ ...value, noteSearch: "" })} color={theme.onSurfaceVariant} />
          )}
        </View>
      </Section>
    </Fragment>
  );
};

export default FilterEditor;
