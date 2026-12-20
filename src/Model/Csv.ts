import type { ActivityType, ClimbingGrade, DataPoint, SubUnit } from "./StoreTypes";
import { numberToString, ratingScalePoints } from "./Unit.ts";
import { normalizeText } from "./Filter.ts";

/**
 * An activity as a CSV table, for spreadsheets and AI chats. One header row: the date,
 * the values named by what they mean and in what unit, the note, then one column per tag
 * group. Pure, so `node --test` covers it.
 */

type Cell = string | number | null;

/** One or two columns of a value: what they are called, and what each point puts in them */
type Column = { header: string; cell: (point: DataPoint) => Cell };

const GRADE_NAMES: Record<ClimbingGrade, string> = {
  uiaa: "UIAA",
  french: "French",
  font: "Font",
  "v-scale": "V-scale",
  yds: "YDS",
};

/** What a value is measured in, for the header: "kg", "hours, decimal", "Likert 1–7"; null for a plain number */
export const unitHint = (unit: SubUnit): string | null => {
  switch (unit.type) {
    case "number":
      return unit.symbol === "" ? null : unit.symbol;
    case "count":
      return "count";
    case "percentage":
      return "%";
    case "distance":
    case "weight":
      return unit.unit;
    case "time":
      return unit.unit === "hours" ? "hours, decimal" : "seconds";
    case "climbing_grade":
      return GRADE_NAMES[unit.grade];
    case "rating":
      switch (unit.rating) {
        case "stars":
          return `stars 0–${unit.stars}${unit.half_stars ? ", halves" : ""}`;
        case "likert-scale":
          return `Likert 1–${unit.levels}`;
        case "nrs-11":
          return "NRS 0–10";
        case "rpe":
          return unit.rpe === 6 ? "Borg RPE 6–20" : "Borg CR10 0–10";
        case "hedonic-scale":
          return `hedonic 1–${unit.levels}`;
        case "grading":
          return unit.scale === "A-F" ? "grade 1–6, 1 = A best" : "grade 1–5, 1 best";
      }
  }
};

const withHint = (name: string, hint: string | null) => (hint === null ? name : `${name} (${hint})`);

/** The columns of one value: one, or two where the number alone means little to a reader */
const valueColumns = (name: string, unit: SubUnit, value: (point: DataPoint) => number | null): Column[] => {
  const hint = unitHint(unit);
  if (unit.type === "climbing_grade") {
    // The grade as climbers write it, then the app's number for it, which sorts and plots
    return [
      { header: withHint(name, hint), cell: (point) => emptyAsNull(numberToString(value(point), unit)) },
      { header: `${name} (${hint}, numeric: higher is harder)`, cell: (point) => value(point) },
    ];
  }
  const number: Column = { header: withHint(name, hint), cell: (point) => value(point) };
  if (unit.type === "rating" && unit.rating !== "stars" && unit.rating !== "nrs-11" && unit.rating !== "rpe") {
    // Named steps: "Agree", or the grade's letter
    const points = ratingScalePoints(unit);
    const named = (v: number | null) => {
      const step = points.find((p) => p.value === v);
      if (step === undefined) return null;
      return unit.rating === "grading" && unit.scale === "A-F" ? step.label : step.description;
    };
    return [number, { header: `${name} (label)`, cell: (point) => named(value(point)) }];
  }
  return [number];
};

const emptyAsNull = (text: string): string | null => (text === "" ? null : text);

const numberOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** The table's rows, the header first */
export const csvRows = (activity: ActivityType): Cell[][] => {
  const unit = activity.unit;
  const values: Column[] =
    unit.type === "none"
      ? []
      : unit.type === "single"
        ? valueColumns("Value", unit.unit, (point) => numberOf(point.value))
        : unit.values.flatMap((sub) =>
            valueColumns(sub.name, sub.unit, (point) =>
              typeof point.value === "object" && point.value !== null ? numberOf(point.value[sub.name]) : null,
            ),
          );
  const groups: Column[] = activity.tagGroups.map((group) => ({
    header: `Tags: ${group.tags.map((tag) => tag.name).join(" / ")}`,
    cell: (point) => group.tags.find((tag) => (point.tags ?? []).includes(tag.name))?.name ?? null,
  }));
  const columns: Column[] = [
    { header: "Date", cell: (point) => point.date },
    ...values,
    { header: "Note", cell: (point) => point.note ?? null },
    ...groups,
  ];
  return [columns.map((c) => c.header), ...activity.dataPoints.map((point) => columns.map((c) => c.cell(point)))];
};

/** One cell: a number as JavaScript writes it (always a "." decimal point), text quoted only where it must be */
const renderCell = (cell: Cell): string => {
  if (cell === null) return "";
  if (typeof cell === "number") return cell.toString();
  return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
};

/** RFC 4180: comma-separated, CRLF between rows */
export const renderCsv = (rows: Cell[][]): string => rows.map((row) => row.map(renderCell).join(",")).join("\r\n");

export const activityCsv = (activity: ActivityType): string => renderCsv(csvRows(activity));

/** An activity's name as a file name: "Běh & plavání!" → "beh-plavani" */
export const fileSlug = (activityName: string): string => {
  const slug = normalizeText(activityName)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "activity" : slug;
};

/** "climbing-2026-12-20.csv": the activity's name, plain, and the day */
export const csvFileName = (activityName: string, date: string): string => `${fileSlug(activityName)}-${date}.csv`;
