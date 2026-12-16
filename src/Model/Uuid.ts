import * as Crypto from "expo-crypto";

/** Generates ids and timestamps for the store. Pure model code takes these as parameters, so it can be tested. */
export type Env = {
  newUuid: () => string;
  // ISO 8601 timestamp
  now: () => string;
};

export const newUuid = (): string => Crypto.randomUUID();

export const env: Env = {
  newUuid,
  now: () => new Date().toISOString(),
};
