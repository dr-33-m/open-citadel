/**
 * A conversation as the cloud is sent it, photos included.
 *
 * The whole transcript goes out on every request, so only the reader's two
 * latest turns with photos carry them, the one being sent counted. An older
 * turn says in a line that there were some (`messagesKeepingImages`).
 */
import type { MultimodalContent, UIMessage } from '@tanstack/ai-client';
import { inlineImagePart, messagesKeepingImages, textWithStandIn, type InlineImagePart } from 'samwell-shared';

import { chatImageBase64 } from '@/services/chat-image-files';
import { isToolCallMessage } from '@/services/chat-transcript';
import type { ChatImage } from '@/utils/chat-image';

type Spoken = {
  id: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  createdAt: string;
  images?: readonly ChatImage[];
};

type Part = { type: 'text'; content: string } | InlineImagePart;

/** The message being sent has no row in the history it is added to. */
const OUTGOING = 'outgoing';

/** Words, then each photo that can still be read; one that cannot is stood in for. */
async function partsWithPhotos(words: string, images: readonly ChatImage[]): Promise<Part[]> {
  const read = await Promise.all(
    images.map(async (image) => {
      const base64 = await chatImageBase64(image.uri);
      return base64 === null ? null : inlineImagePart(base64, image.mimeType);
    }),
  );
  const photos = read.filter((part) => part !== null);
  const text = textWithStandIn(words, images.length - photos.length);
  return [...(text ? [{ type: 'text' as const, content: text }] : []), ...photos];
}

/** The earlier turns, and the parts of the one being sent when it has photos. */
export async function cloudMessages(
  history: readonly Spoken[],
  content: string,
  images: readonly ChatImage[] = [],
): Promise<{ history: UIMessage[]; outgoing: string | MultimodalContent }> {
  const spoken = history.filter((m) => m.role !== 'tool' && !isToolCallMessage(m.content));
  const keeping = messagesKeepingImages(
    [...spoken, { id: OUTGOING, role: 'user', images }].map((m) => ({
      id: m.id,
      role: m.role,
      images: m.images?.length ?? 0,
    })),
  );

  const earlier = await Promise.all(
    spoken.map(async (message): Promise<UIMessage> => {
      const count = message.images?.length ?? 0;
      return {
        id: message.id,
        role: message.role as UIMessage['role'],
        createdAt: new Date(message.createdAt),
        parts:
          count > 0 && keeping.has(message.id)
            ? await partsWithPhotos(message.content, message.images!)
            : [{ type: 'text', content: textWithStandIn(message.content, count) }],
      };
    }),
  );

  if (images.length === 0) return { history: earlier, outgoing: content };
  return { history: earlier, outgoing: { content: await partsWithPhotos(content, images) } };
}
