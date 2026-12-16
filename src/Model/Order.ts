import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import type { OrderKey } from "./StoreTypes";

/**
 * Positions of tabs and of activities within a tab are fractional keys: strings that sort
 * by plain comparison, with a new key always available between any two. Moving an item
 * changes only its own key, so a reorder is a change to one record, which keeps exports
 * mergeable.
 */

/** Orders keys by plain string comparison. Not `localeCompare`: the keys rely on code-unit order. */
export const compareOrder = (a: OrderKey, b: OrderKey): number => (a < b ? -1 : a > b ? 1 : 0);

/** A key between `before` and `after`; null means "no bound" on that side. */
export const keyBetween = (before: OrderKey | null, after: OrderKey | null): OrderKey =>
  generateKeyBetween(before, after);

/** `n` ascending keys between `before` and `after`. */
export const keysBetween = (before: OrderKey | null, after: OrderKey | null, n: number): OrderKey[] =>
  generateNKeysBetween(before, after, n);

/** Sorts items by their `order`, without changing the input. */
export const byOrder = <T extends { order: OrderKey }>(items: T[]): T[] =>
  [...items].sort((a, b) => compareOrder(a.order, b.order));
