/**
 * State types cho server action /admin/settings.
 */

export type SettingsState =
  | { kind: "idle" }
  | { kind: "success"; message: string; savedKey: string }
  | { kind: "error"; message: string; key?: string };

export const INITIAL_SETTINGS_STATE: SettingsState = { kind: "idle" };
