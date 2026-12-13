import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';

import { describe, expect, it } from 'vitest';

import { canEncodeMp3, encoderArgs, pcmToMp3 } from '../tts-encode.js';

describe('encoderArgs', () => {
  it('reads raw 16-bit PCM of the maker’s shape and writes mono MP3 with no Xing header', () => {
    const args = encoderArgs({ sampleRate: 24_000, channels: 1 });
    expect(args.join(' ')).toContain('-f s16le -ar 24000 -ac 1 -i pipe:0');
    expect(args.join(' ')).toContain('-b:a 64k -write_xing 0');
    expect(args.at(-1)).toBe('pipe:1');
  });
});

describe.runIf(canEncodeMp3())('pcmToMp3, with ffmpeg', () => {
  it('turns a second of PCM into MP3 frames as it streams, and counts what came in', async () => {
    const rate = 24_000;
    const pcm = new Uint8Array(rate * 2);
    const view = new DataView(pcm.buffer);
    for (let i = 0; i < rate; i++) view.setInt16(i * 2, Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 8000), true);
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(pcm.slice(0, rate));
        controller.enqueue(pcm.slice(rate));
        controller.close();
      },
    });
    let counted = 0;
    const out = pcmToMp3(source, { sampleRate: rate, channels: 1 }, { onSourceBytes: (n) => (counted += n) });
    const bytes = new Uint8Array(await new Response(out).arrayBuffer());
    expect(counted).toBe(pcm.length);
    expect(bytes.length).toBeGreaterThan(1000);
    // The first frame header: no ID3 tag, no Xing frame in front of the audio.
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1] & 0xe0).toBe(0xe0);
  });
});

/*
 * A client that goes away mid-stream, and an ffmpeg that dies on its own, must
 * end one request and never the server: both used to raise an event nobody
 * was listening for.
 */
describe('pcmToMp3, when the stream or ffmpeg ends early', () => {
  function fakeEncoder() {
    const emitter = new EventEmitter();
    const stdout = new EventEmitter();
    const stderr = new EventEmitter();
    const stdin = Object.assign(new EventEmitter(), {
      writes: 0,
      write() {
        this.writes += 1;
        return true;
      },
      end() {},
    });
    const process = Object.assign(emitter, {
      stdin,
      stdout,
      stderr,
      killed: false,
      kill() {
        this.killed = true;
        return true;
      },
    });
    return process as unknown as ChildProcessWithoutNullStreams & { killed: boolean; stdin: typeof stdin };
  }

  /** Some audio, then nothing more for as long as the test runs, like a maker that is still talking. */
  const endless = () =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(8));
      },
    });

  it('survives data from ffmpeg that arrives after the stream was cancelled', async () => {
    const encoder = fakeEncoder();
    const out = pcmToMp3(endless(), { sampleRate: 24_000, channels: 1 }, { spawnImpl: () => encoder });
    const reader = out.getReader();
    await reader.cancel();
    expect(encoder.killed).toBe(true);
    // An in-flight chunk and the close that follows the kill: neither may throw.
    expect(() => encoder.stdout.emit('data', Buffer.from([1, 2, 3]))).not.toThrow();
    expect(() => encoder.emit('close', null)).not.toThrow();
  });

  it('has a listener for the error that a write into a dead ffmpeg raises', () => {
    const encoder = fakeEncoder();
    pcmToMp3(endless(), { sampleRate: 24_000, channels: 1 }, { spawnImpl: () => encoder });
    expect(encoder.stdin.listenerCount('error')).toBeGreaterThan(0);
    expect(() => encoder.stdin.emit('error', new Error('write EPIPE'))).not.toThrow();
  });

  it('errors the stream, once, when ffmpeg fails by itself', async () => {
    const encoder = fakeEncoder();
    const out = pcmToMp3(endless(), { sampleRate: 24_000, channels: 1 }, { spawnImpl: () => encoder });
    const reader = out.getReader();
    encoder.emit('close', 1);
    await expect(reader.read()).rejects.toThrow(/ffmpeg exited 1/);
    expect(() => encoder.emit('close', 1)).not.toThrow();
  });
});
