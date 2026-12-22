/**
 * Audify Audio Encoders Suite
 * Multi-format binary serialization for:
 * - WAV (16-bit PCM, 24-bit PCM, 32-bit Float)
 * - AIFF (16-bit, 24-bit Big-Endian PCM)
 * - MP3 (128, 192, 256, 320 kbps via lamejs)
 * - File size estimation utility
 */

import lamejs from "lamejs";
import MPEGMode from "lamejs/src/js/MPEGMode.js";
import Lame from "lamejs/src/js/Lame.js";
import BitStream from "lamejs/src/js/BitStream.js";
export { encodeWav, encodeAiff, estimateExportFileSize } from "./wav-aiff-encoders";

/**
 * lamejs 1.2.1 compiles its sources into files that reference `MPEGMode`,
 * `Lame` and `BitStream` as bare identifiers (leftovers from the originally
 * concatenated browser bundle). Under modern bundlers those names are
 * undefined, so `new lamejs.Mp3Encoder(...)` would throw
 * "MPEGMode is not defined". Re-exposing them on the global object fixes this.
 */
if (typeof globalThis !== "undefined") {
  const g = globalThis as Record<string, unknown>;
  g.MPEGMode = g.MPEGMode ?? MPEGMode;
  g.Lame = g.Lame ?? Lame;
  g.BitStream = g.BitStream ?? BitStream;
}

/**
 * Encodes an AudioBuffer into an MP3 Blob using lamejs.
 */
export function encodeMp3(buffer: AudioBuffer, kbps: 128 | 192 | 256 | 320 = 320): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;

  if (sampleRate !== 32000 && sampleRate !== 44100 && sampleRate !== 48000) {
    throw new Error(
      `MP3 supports 32 kHz, 44.1 kHz and 48 kHz only (${Math.round(sampleRate / 1000)} kHz requested). Choose WAV or AIFF instead.`
    );
  }

  const mp3encoder = new lamejs.Mp3Encoder(numChannels, sampleRate, kbps);

  const leftChannel = buffer.getChannelData(0);
  const rightChannel = numChannels > 1 ? buffer.getChannelData(1) : leftChannel;
  const numSamples = leftChannel.length;

  const leftInt16 = new Int16Array(numSamples);
  const rightInt16 = new Int16Array(numSamples);

  for (let i = 0; i < numSamples; i++) {
    const sl = Math.max(-1, Math.min(1, leftChannel[i]));
    leftInt16[i] = sl < 0 ? sl * 0x8000 : sl * 0x7fff;

    const sr = Math.max(-1, Math.min(1, rightChannel[i]));
    rightInt16[i] = sr < 0 ? sr * 0x8000 : sr * 0x7fff;
  }

  const mp3Data: Uint8Array[] = [];
  const chunkSize = 1152;

  for (let i = 0; i < numSamples; i += chunkSize) {
    const leftChunk = leftInt16.subarray(i, i + chunkSize);
    const rightChunk = rightInt16.subarray(i, i + chunkSize);

    let mp3buf: Int8Array;
    if (numChannels === 1) {
      mp3buf = mp3encoder.encodeBuffer(leftChunk);
    } else {
      mp3buf = mp3encoder.encodeBuffer(leftChunk, rightChunk);
    }

    if (mp3buf.length > 0) {
      mp3Data.push(new Uint8Array(mp3buf));
    }
  }

  const endBuf = mp3encoder.flush();
  if (endBuf.length > 0) {
    mp3Data.push(new Uint8Array(endBuf));
  }

  return new Blob(mp3Data as BlobPart[], { type: "audio/mp3" });
}
