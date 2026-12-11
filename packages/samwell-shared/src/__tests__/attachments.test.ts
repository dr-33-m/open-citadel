import { describe, expect, it } from 'vitest';

import {
  IMAGE_HISTORY_TURNS,
  MAX_IMAGE_BASE64_LENGTH,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_MESSAGE,
  MAX_IMAGES_PER_REQUEST,
  checkAttachments,
  checkImagePart,
  decodedBase64Bytes,
  imageStandIn,
  inlineImagePart,
  messagesKeepingImages,
  textWithStandIn,
} from '../attachments';

/** Bytes that start as the type does, `size` of them, as base64. */
function image(size = 64, header = [0xff, 0xd8, 0xff, 0xe0]): string {
  const bytes = Buffer.alloc(size, 7);
  Buffer.from(header).copy(bytes);
  return bytes.toString('base64');
}

const jpeg = () => inlineImagePart(image(), 'image/jpeg');
const png = () => inlineImagePart(image(64, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png');
const webp = () => inlineImagePart(Buffer.from('RIFF\0\0\0\0WEBPVP8 ').toString('base64'), 'image/webp');
const user = (...content: unknown[]) => ({ role: 'user', content });

describe('the limits', () => {
  it('are the plan’s', () => {
    expect(MAX_IMAGES_PER_MESSAGE).toBe(4);
    expect(MAX_IMAGE_BYTES).toBe(1_572_864);
    expect(IMAGE_HISTORY_TURNS).toBe(2);
    expect(MAX_IMAGES_PER_REQUEST).toBe(8);
  });

  it('counts the decoded bytes of a base64 string', () => {
    for (const size of [1, 2, 3, 4, 1000, MAX_IMAGE_BYTES]) {
      expect(decodedBase64Bytes(Buffer.alloc(size).toString('base64'))).toBe(size);
    }
  });

  it('takes a jpeg, a png and a webp', () => {
    for (const part of [jpeg(), png(), webp()]) expect(checkImagePart(part)).toBeNull();
  });

  it('takes an image of exactly the largest size', () => {
    const part = inlineImagePart(image(MAX_IMAGE_BYTES), 'image/jpeg');
    expect(part.source.value.length).toBeLessThanOrEqual(MAX_IMAGE_BASE64_LENGTH);
    expect(checkImagePart(part)).toBeNull();
  });

  it('refuses an image one byte over', () => {
    expect(checkImagePart(inlineImagePart(image(MAX_IMAGE_BYTES + 1), 'image/jpeg'))).toBe('image_too_large');
  });

  it('refuses any other type', () => {
    const part = { type: 'image', source: { type: 'data', value: image(), mimeType: 'image/gif' } };
    expect(checkImagePart(part)).toBe('image_type');
  });

  it('refuses an address in place of the bytes', () => {
    const part = { type: 'image', source: { type: 'url', value: 'https://example.com/a.jpg' } };
    expect(checkImagePart(part)).toBe('image_data');
  });

  it('refuses bytes that are not the type they say', () => {
    expect(checkImagePart(inlineImagePart(image(), 'image/png'))).toBe('image_data');
    expect(checkImagePart(inlineImagePart(`data:image/jpeg;base64,${image()}`, 'image/jpeg'))).toBe('image_data');
    expect(checkImagePart({ type: 'image' })).toBe('image_data');
  });
});

describe('a whole conversation', () => {
  it('takes a full load: four images in each of the two latest turns', () => {
    const four = () => user(jpeg(), jpeg(), jpeg(), jpeg());
    expect(checkAttachments([four(), { role: 'assistant', content: 'Yes.' }, four()])).toBeNull();
  });

  it('takes a conversation of words alone', () => {
    expect(checkAttachments([{ role: 'user', content: 'Hello' }, { role: 'assistant' }])).toBeNull();
  });

  it('refuses five images in a message', () => {
    expect(checkAttachments([user(jpeg(), jpeg(), jpeg(), jpeg(), jpeg())])).toBe('too_many_images');
  });

  it('refuses images in a third turn', () => {
    expect(checkAttachments([user(jpeg()), user(jpeg()), user(jpeg())])).toBe('too_many_image_turns');
  });

  it('refuses more images than a request holds, whoever sent them', () => {
    const four = (role: string) => ({ role, content: [jpeg(), jpeg(), jpeg(), jpeg()] });
    expect(checkAttachments([four('tool'), four('tool'), four('user')])).toBe('too_many_image_turns');
  });

  it('refuses a bad image wherever it sits', () => {
    const gif = { type: 'image', source: { type: 'data', value: 'R0lGOD', mimeType: 'image/gif' } };
    expect(checkAttachments([{ role: 'tool', content: [gif] }, user(jpeg())])).toBe('image_type');
  });

  it('refuses a document, a sound or a video', () => {
    for (const type of ['document', 'audio', 'video']) {
      expect(checkAttachments([user({ type, source: { type: 'data', value: 'AAAA' } })])).toBe('unsupported_attachment');
    }
  });
});

describe('the history window', () => {
  const turn = (id: string, images: number, role = 'user') => ({ id, role, images });

  it('keeps the two latest turns that have images, however far back', () => {
    const kept = messagesKeepingImages([
      turn('a', 1),
      turn('b', 2),
      turn('c', 0),
      turn('d', 0),
      turn('e', 3),
      turn('f', 0),
    ]);
    expect([...kept]).toEqual(['b', 'e']);
  });

  it('counts the message being sent as one of them', () => {
    expect([...messagesKeepingImages([turn('a', 1), turn('b', 1), turn('new', 1)])]).toEqual(['b', 'new']);
  });

  it('ignores what is not the reader’s', () => {
    expect([...messagesKeepingImages([turn('a', 1), turn('b', 1, 'assistant')])]).toEqual(['a']);
  });
});

describe('the stand-in', () => {
  it('is one line, and says how many', () => {
    expect(imageStandIn(1)).toBe('[A photo was shared here. You cannot see it now.]');
    expect(imageStandIn(3)).toBe('[3 photos were shared here. You cannot see them now.]');
    expect(imageStandIn(3)).not.toContain('\n');
  });

  it('goes over the words, and stands alone without any', () => {
    expect(textWithStandIn('What is this?', 1)).toBe(`${imageStandIn(1)}\nWhat is this?`);
    expect(textWithStandIn('', 2)).toBe(imageStandIn(2));
    expect(textWithStandIn('Just words', 0)).toBe('Just words');
  });
});
