/**
 * TV-remote buttons as key combos, for Android TV and other targets driven by a remote.
 * The arrows, select, and volume are standard keys. Back, home, and play/pause are what
 * Linux and Android understand from a USB keyboard; other systems may ignore them.
 */
export const REMOTE_BUTTONS = {
  up: "up",
  down: "down",
  left: "left",
  right: "right",
  select: "enter",
  back: "back",
  home: "meta+enter",
  menu: "menu",
  play_pause: "playpause",
  volume_up: "volumeup",
  volume_down: "volumedown",
  mute: "mute",
} as const;

export type RemoteButton = keyof typeof REMOTE_BUTTONS;

export const REMOTE_BUTTON_NAMES = Object.keys(REMOTE_BUTTONS) as [RemoteButton, ...RemoteButton[]];
