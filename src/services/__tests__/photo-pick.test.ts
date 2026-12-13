import { MAX_IMAGE_BYTES } from 'samwell-shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/* The phone's picker and image library, faked: each saved file is as big as the test says. */
let cameraAllowed = true;
let picked: { uri: string }[] = [];
/** The size a photo saves at, by its address and the quality asked for. */
let sizeAt: (uri: string, quality: number) => number = () => 1000;
let size = { width: 4032, height: 3024 };
const sizes = new Map<string, number>();
const resize = vi.fn();
const deleted: string[] = [];

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: async () => ({ granted: cameraAllowed }),
  launchCameraAsync: async () => ({ canceled: picked.length === 0, assets: picked }),
  launchImageLibraryAsync: async () => ({ canceled: picked.length === 0, assets: picked }),
}));
vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => {
      let rendered = size;
      const context = {
        resize: (to: { width?: number; height?: number }) => {
          resize(to);
          rendered = { width: 1568, height: 1176 };
          return context;
        },
        renderAsync: async () => {
          if (uri.includes('broken')) throw new Error('not an image');
          return {
            ...rendered,
            saveAsync: async ({ compress }: { compress: number }) => {
              const saved = `${uri}@${compress}`;
              sizes.set(saved, sizeAt(uri, compress));
              return { uri: saved, ...rendered };
            },
          };
        },
      };
      return context;
    },
  },
}));
vi.mock('expo-file-system', () => ({
  File: class {
    constructor(private uri: string) {}
    get size() {
      return sizes.get(this.uri) ?? 0;
    }
    delete() {
      deleted.push(this.uri);
    }
  },
}));
let ids = 0;
vi.mock('@/services/rows', () => ({ newId: () => `id-${++ids}` }));

const { pickPhotos } = await import('@/services/photo-pick');

const pick = (source: 'library' | 'camera' = 'library', room = 4) => pickPhotos(source, room, () => {});

beforeEach(() => {
  cameraAllowed = true;
  picked = [{ uri: 'a' }];
  sizeAt = () => 1000;
  size = { width: 4032, height: 3024 };
  deleted.length = 0;
  resize.mockClear();
});

describe('picking photos', () => {
  it('shrinks a big one and saves it as a JPEG at 0.8', async () => {
    const result = await pick();
    expect(resize).toHaveBeenCalledWith({ width: 1568 });
    expect(result).toMatchObject({
      kind: 'picked',
      photos: [{ uri: 'a@0.8', mimeType: 'image/jpeg', width: 1568, height: 1176 }],
      leftOut: { tooLarge: 0, failed: 0, overLimit: 0 },
    });
  });

  it('leaves a small one its size', async () => {
    size = { width: 800, height: 600 };
    await pick();
    expect(resize).not.toHaveBeenCalled();
  });

  it('saves one that is too big at a lower quality, and drops the first try', async () => {
    sizeAt = (_uri, quality) => (quality === 0.8 ? MAX_IMAGE_BYTES + 1 : MAX_IMAGE_BYTES);
    expect(await pick()).toMatchObject({ photos: [{ uri: 'a@0.6' }] });
    expect(deleted).toEqual(['a@0.8']);
  });

  it('leaves out one that no quality gets under the limit', async () => {
    sizeAt = () => MAX_IMAGE_BYTES + 1;
    expect(await pick()).toMatchObject({ photos: [], leftOut: { tooLarge: 1 } });
  });

  it('adds the ones it can when one cannot be opened', async () => {
    picked = [{ uri: 'broken' }, { uri: 'b' }];
    expect(await pick()).toMatchObject({ photos: [{ uri: 'b@0.8' }], leftOut: { failed: 1 } });
  });

  it('takes no more than there is room for, whatever the picker hands back', async () => {
    picked = [{ uri: 'a' }, { uri: 'b' }, { uri: 'c' }];
    const result = await pick('library', 2);
    expect(result).toMatchObject({ leftOut: { overLimit: 1 } });
    expect(result.kind === 'picked' && result.photos).toHaveLength(2);
  });

  it('says when the camera is not allowed', async () => {
    cameraAllowed = false;
    expect(await pick('camera')).toEqual({ kind: 'denied' });
  });

  it('is nothing when they back out', async () => {
    picked = [];
    expect(await pick()).toEqual({ kind: 'cancelled' });
  });
});
