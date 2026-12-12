import { useQuery } from '@tanstack/react-query';

import { resolveCloudSelection } from '@/features/tts/utils/cloud-voices';
import { createCloudVoicesQueryOptions } from '@/query-manager/cloud-voices';
import { isCloudVoice } from '@/services/device-tts/catalogue';
import { useSettingsStore } from '@/stores/settings';
import { useSubscriptionStore } from '@/stores/subscription';

/**
 * The cloud voice a reader is on, in one place: the catalogue the server
 * offers, the plan held, the voice stored, and the voice and voice box that
 * resolve to (the default one when none was ever chosen, or the chosen one is
 * no longer offered).
 *
 * The voice pane, the Listen sheet and the usage page's hours of listening all
 * ask this, so they cannot disagree about who is reading. The stored voice is
 * the active one when that is a cloud voice, else the last cloud one
 * remembered.
 */
export function useCloudVoiceInUse() {
  const figures = useQuery(createCloudVoicesQueryOptions()).data ?? null;
  const plan = useSubscriptionStore((s) => (s.status === 'active' ? s.plan : null));
  const ttsVoice = useSettingsStore((s) => s.ttsVoice);
  const ttsCloudVoice = useSettingsStore((s) => s.ttsCloudVoice);
  const stored = isCloudVoice(ttsVoice) ? ttsVoice : ttsCloudVoice;
  // Without a plan there is nothing to choose, and so nothing in use.
  const selection =
    plan && figures ? resolveCloudSelection(stored, figures.models, figures.byPlan[plan]?.defaultModelId ?? null) : null;

  return { figures, plan, stored, selection };
}
