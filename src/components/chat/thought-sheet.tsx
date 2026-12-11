import React from 'react';
import { View } from 'react-native';

import { ThoughtTrace } from '@/components/chat/thought-trace';
import { FitSheet } from '@/components/fit-sheet';
import { ThemedText } from '@/components/themed-text';
import { thoughtForLabel } from '@/components/ui/reasoning';
import { spacing } from '@/constants/theme';
import { ROUTER_LINE } from '@/features/billing/utils/plan-offer-copy';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { replyThoughtTitle, type ReplyThought } from '@/utils/reply-thought';

export interface ThoughtSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Kept by the caller while the sheet slides away, so it does not empty as it goes. */
  reply: ReplyThought | null;
}

const CONTENT = { paddingHorizontal: spacing[6], paddingTop: spacing[2], paddingBottom: spacing[4] };

/**
 * The brain behind a reply, raised from the brain in its footer
 * (`ThoughtButton`). The title says how long he thought and which brain
 * answered, pinned while the trace (`ThoughtTrace`), from where he started to
 * where he finished, scrolls under it when it is long. A brain that did not
 * think out loud has the title and one line. One per conversation.
 */
export function ThoughtSheet({ visible, onClose, reply }: ThoughtSheetProps) {
  const muted = useThemeTokens()['--color-muted-foreground'];
  const thought = reply?.thought ?? null;
  const title = reply
    ? replyThoughtTitle(thought ? thoughtForLabel(thought.seconds ?? undefined) : null, reply.brain)
    : '';
  const header = (
    <View className="gap-1 px-6 pb-3">
      <ThemedText type="headlineSm">{title}</ThemedText>
      <ThemedText type="bodySm" color={muted}>
        {thought ? 'What Samwell worked through before he answered.' : ROUTER_LINE}
      </ThemedText>
    </View>
  );

  return (
    <FitSheet visible={visible} onClose={onClose} header={header} contentStyle={CONTENT}>
      {thought ? <ThoughtTrace text={thought.text} /> : null}
    </FitSheet>
  );
}
