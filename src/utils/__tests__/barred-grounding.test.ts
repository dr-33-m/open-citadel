import { expect, it } from 'vitest';

import { withoutBarredGrounding } from '@/utils/barred-grounding';

it('takes the post out of what opened the chat, and leaves the conversation', () => {
  const chat = [
    { id: '1', role: 'system', content: 'You are discussing "X". The whole post.' },
    { id: '2', role: 'user', content: 'What does it mean?' },
    { id: '3', role: 'assistant', content: 'This.' },
  ];
  expect(withoutBarredGrounding(chat, 'Kept.')).toEqual([{ id: '1', role: 'system', content: 'Kept.' }, chat[1], chat[2]]);
});
