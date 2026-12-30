import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { KiwiConfig } from "./config.js";

/** Everything that can be switched on and off while the server runs, in the order the viewer shows it. */
export const SETTINGS = {
  invertScroll: {
    label: "Reverse scroll direction",
    help: "For targets with natural scrolling, like most Macs",
    initial: (config: KiwiConfig) => config.invertScroll,
  },
  detectBars: {
    label: "Detect black bars",
    help: "Keeps clicks accurate when the target's picture doesn't fill the frame",
    initial: (config: KiwiConfig) => config.detectBars,
  },
  smoothVideo: {
    label: "60 fps video",
    help: "Smoother motion in the viewer, for more CPU while it is open. Off is 30 fps",
    initial: (config: KiwiConfig) => config.viewerFps > 30,
  },
} satisfies Record<string, { label: string; help: string; initial: (config: KiwiConfig) => boolean }>;

export type SettingKey = keyof typeof SETTINGS;

export const isSettingKey = (key: unknown): key is SettingKey => typeof key === "string" && Object.hasOwn(SETTINGS, key);

/** Where `serve` and stdio sessions keep what you switched in the viewer. */
export function settingsFile(): string {
  return process.env.KIWI_SETTINGS_FILE || join(homedir(), ".config", "cytrence-kiwi", "settings.json");
}

/**
 * The switches' current values. They start from the environment (see `loadConfig`); what
 * you switch in the viewer wins over that, and is kept in `file` when there is one.
 */
export class Settings {
  private changed: Partial<Record<SettingKey, boolean>> = {};

  constructor(
    private readonly config: KiwiConfig,
    private readonly file?: string,
  ) {
    if (file) this.changed = readSettings(file);
  }

  get(key: SettingKey): boolean {
    return this.changed[key] ?? SETTINGS[key].initial(this.config);
  }

  /** For things the agent may only do once you've switched them on. */
  require(key: SettingKey): void {
    if (this.get(key)) return;
    throw new Error(
      `"${SETTINGS[key].label}" is off. Ask the user to switch it on under Settings in the live viewer's Kiwi panel if they want this.`,
    );
  }

  /** Applies at once. Throws when it couldn't be saved, in which case it lasts until the server stops. */
  set(key: SettingKey, value: boolean): void {
    // Another session may have saved a different switch since we started.
    if (this.file) this.changed = { ...this.changed, ...readSettings(this.file) };
    this.changed[key] = value;
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, `${JSON.stringify(this.changed, null, 2)}\n`);
    } catch (err) {
      throw new Error(`Changed, but only until the server stops: ${(err as Error).message}`);
    }
  }

  list(): Array<{ key: SettingKey; label: string; help: string; value: boolean }> {
    return (Object.keys(SETTINGS) as SettingKey[]).map((key) => ({
      key,
      label: SETTINGS[key].label,
      help: SETTINGS[key].help,
      value: this.get(key),
    }));
  }
}

/** Skips anything unknown or malformed, so a damaged file can't switch something on or stop the server. */
function readSettings(file: string): Partial<Record<SettingKey, boolean>> {
  let saved: unknown;
  try {
    saved = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
  const settings: Partial<Record<SettingKey, boolean>> = {};
  for (const [key, value] of Object.entries(saved ?? {})) {
    if (isSettingKey(key) && typeof value === "boolean") settings[key] = value;
  }
  return settings;
}
