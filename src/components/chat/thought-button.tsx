import React from 'react';

import { Brain } from '@/components/icons';
import { Text } from '@/components/ui/text';
import { thoughtForLabel } from '@/components/ui/reasoning';
import { Touchable } from '@/components/ui/touchable';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { asColor } from '@/utils/colors';
import { replyThoughtTitle, type ReplyThought } from '@/utils/reply-thought';
import { thoughtDuration } from '@/utils/thought-duration';

interface ThoughtButtonProps {
  reply: ReplyThought;
  /** Raises the sheet with what he thought and which brain answered. */
  onOpen: (reply: ReplyThought) => void;
}

/**
 * The brain behind a reply, in its footer beside the copy button and the
 * sources: a brain glyph, and how long he thought ("12s") when he did. A tap
 * raises the sheet (`ThoughtSheet`), as the sources do, which names the brain
 * and holds the whole trace. A brain because the models are his brains
 * everywhere else in the app.
 */
export const ThoughtButton = React.memo(function ThoughtButton({ reply, onOpen }: ThoughtButtonProps) {
  const muted = asColor(useThemeTokens()['--color-muted-foreground']);
  const open = React.useCallback(() => onOpen(reply), [onOpen, reply]);
  const { thought, brain } = reply;
  const title = replyThoughtTitle(thought ? thoughtForLabel(thought.seconds ?? undefined) : null, brain);
  const label = thought ? `${title}. Show what he thought.` : `${title}.`;
  const seconds = thought?.seconds ?? null;
  return (
    <Touchable onPress={open} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} className="flex-row items-center gap-1.5 py-1">
      <Brain size={16} color={muted} />
      {seconds !== null ? <Text className="text-sm text-muted-foreground">{thoughtDuration(seconds)}</Text> : null}
    </Touchable>
  );
});
