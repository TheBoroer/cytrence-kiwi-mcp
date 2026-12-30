/**
 * Settings of the Kiwi's video chip, over its vendor HID interface. This doesn't touch the
 * serial link or the video stream. See docs/PROTOCOL.md.
 */
const VIDEO_VID = 0x345f;
const VIDEO_PID = 0x2130;
const REPORT_LENGTH = 9;

/**
 * Resolutions the Kiwi can offer the target, by the id the chip knows them under. It also has
 * 4096x2160 (1), left out because the Kiwi shrinks everything to 1080p: more detail is lost than gained.
 */
export const RESOLUTIONS = {
  "1920x1080": 10,
  "1280x720": 11,
  "1280x960": 12,
  "1024x768": 13,
  "800x600": 14,
  "640x480": 15,
  "1280x1024": 16,
} as const;

export type Resolution = keyof typeof RESOLUTIONS;
export const RESOLUTION_NAMES = Object.keys(RESOLUTIONS) as [Resolution, ...Resolution[]];

/** Each 0 to 100. The official app's defaults are all 50. */
export interface Picture {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
}
export const DEFAULT_PICTURE: Readonly<Picture> = { brightness: 50, contrast: 50, saturation: 50, hue: 50 };

export interface VideoSignal {
  width: number;
  height: number;
}

/** The part of a node-hid device this needs. */
export interface HidDevice {
  sendFeatureReport(data: number[]): number;
  getFeatureReport(reportId: number, length: number): number[] | Buffer;
  close(): void;
}

async function openKiwiHid(): Promise<HidDevice> {
  // Loaded on first use: the native module is only needed here.
  const { default: HID } = await import("node-hid");
  // Other capture sticks use the same chip and IDs, so go by the name.
  const found = HID.devices(VIDEO_VID, VIDEO_PID).find((d) => /kiwi|cytrence/i.test(`${d.product} ${d.manufacturer}`));
  if (!found?.path) throw new Error("The Kiwi's video settings aren't available: its video device isn't connected");
  // The official app or another session may have it open too.
  return new HID.HID(found.path, { nonExclusive: true });
}

export class VideoControl {
  constructor(
    private readonly open: () => Promise<HidDevice> = openKiwiHid,
    private readonly switchTimeoutMs = 12_000,
  ) {}

  /** What the target is sending. Undefined when there is no picture. */
  async signal(): Promise<VideoSignal | undefined> {
    const reply = await this.command([0x0b, 1]);
    const width = reply.readUInt16BE(5);
    const height = reply.readUInt16BE(7);
    return width && height ? { width, height } : undefined;
  }

  async setSharpness(on: boolean): Promise<void> {
    await this.command([0x0a, 7, on ? 1 : 0]);
  }

  async setPicture(picture: Picture): Promise<void> {
    const values = [picture.brightness, picture.contrast, picture.saturation, picture.hue];
    if (!values.every((v) => Number.isInteger(v) && v >= 0 && v <= 100)) {
      throw new Error("Picture settings go from 0 to 100");
    }
    await this.command([0x0a, 8, ...values]);
  }

  /** Changes the resolution the Kiwi offers. The target's picture drops out while it switches. */
  async setResolution(resolution: Resolution): Promise<void> {
    await this.command([0x0a, 4, RESOLUTIONS[resolution]]);
    // The target decides what it sends, so wait and see whether it follows.
    const deadline = Date.now() + this.switchTimeoutMs;
    let signal: VideoSignal | undefined;
    do {
      await new Promise((resolve) => setTimeout(resolve, Math.min(500, this.switchTimeoutMs)));
      signal = await this.signal();
      if (signal && `${signal.width}x${signal.height}` === resolution) return;
    } while (Date.now() < deadline);
    throw new Error(
      `Offered ${resolution}, but the target ${signal ? `is sending ${signal.width}x${signal.height}` : "is sending no picture"}`,
    );
  }

  private async command(bytes: number[]): Promise<Buffer> {
    const device = await this.open();
    try {
      const report = [0, ...bytes];
      while (report.length < REPORT_LENGTH) report.push(0);
      device.sendFeatureReport(report);
      const reply = Buffer.from(device.getFeatureReport(0, REPORT_LENGTH));
      if (reply.length < REPORT_LENGTH || reply[1] !== bytes[0] || reply[2] !== 0) {
        throw new Error(`The Kiwi's video chip refused the command (${reply.toString("hex") || "no answer"})`);
      }
      return reply;
    } finally {
      device.close();
    }
  }
}
