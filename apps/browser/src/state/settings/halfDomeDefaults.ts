export const HALF_DOME_SETTING_DEFAULTS = {
  addressBar: "sidebar",
  newTabOpens: "pageAndCommandBar",
  newTabButtonPosition: "top",
  newTabPosition: "top",
  commandBarPlacement: "centred",
} as const;

export type HalfDomeSettingKey = keyof typeof HALF_DOME_SETTING_DEFAULTS;

type HalfDomeGlobals = typeof globalThis & { __HALFDOME_DEFAULTS__?: boolean };

export function halfDomeDefaultsEnabled(): boolean {
  return (globalThis as HalfDomeGlobals).__HALFDOME_DEFAULTS__ !== false;
}

export function enableHalfDomeDefaults(): void {
  (globalThis as HalfDomeGlobals).__HALFDOME_DEFAULTS__ = true;
}

export function halfDomeDefaultFor(key: string, specDefault: unknown): unknown {
  if (!halfDomeDefaultsEnabled()) return specDefault;
  return Object.prototype.hasOwnProperty.call(HALF_DOME_SETTING_DEFAULTS, key)
    ? HALF_DOME_SETTING_DEFAULTS[key as HalfDomeSettingKey]
    : specDefault;
}
