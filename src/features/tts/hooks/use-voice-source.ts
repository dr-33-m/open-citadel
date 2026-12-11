import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PlanId } from 'samwell-shared';

import { CAN_SELL_PLANS } from '@/features/billing/utils/can-sell';
import { cloudPaneView, cloudVoiceForPlan } from '@/features/tts/utils/cloud-voices';
import { CLOUD_PLANS_ELSEWHERE, type VoiceSource } from '@/features/tts/utils/voice-copy';
import { useCloudIdentity } from '@/hooks/use-cloud-identity';
import { createCloudVoicesQueryOptions } from '@/query-manager/cloud-voices';
import { queryClient } from '@/lib/query-client';
import { billingKeys } from '@/query-manager/billing/keys';
import type { PlanPreview } from '@/services/billing-plans';
import { useSettingsStore } from '@/stores/settings';
import { useSubscriptionStore } from '@/stores/subscription';

/**
 * Put the reading voice on the cloud voice this plan reads in: the one
 * remembered, or the default. Read when a plan has just been bought, so the
 * answer is the one in hand now, not the one at render. Also where a plan
 * bought mid-book lands (`use-cloud-voice-failure`).
 */
export function landOnCloud(plan: PlanId): void {
  const figures = queryClient.getQueryData<PlanPreview>(billingKeys.planPreview())?.voices;
  const state = useSettingsStore.getState();
  const key = cloudVoiceForPlan(figures, plan, state.ttsCloudVoice);
  if (key) void state.setTtsVoice(key);
}

/**
 * The two sources and what sits under Cloud.
 *
 * Choosing Cloud with a plan goes straight to the cloud voice last chosen
 * (or the plan's default). Without one it can still be chosen, as Samwell's
 * own Cloud can: the plans are then drawn where the voices would be (`pane`),
 * and buying one there turns them into the voices. Nobody is sent to Settings
 * to buy. Where this build cannot sell plans, Cloud stays shut and says why.
 *
 * Looking is not choosing: the reading voice stays on the phone until a plan
 * is held, so `shown` (the side chosen and the pane under it) is this panel's
 * own, and follows the saved voice whenever that changes.
 *
 * A plan that ends while a cloud voice is chosen puts the voice back on the
 * phone.
 */
export function useVoiceSource({ source, selectDevice }: { source: VoiceSource; selectDevice: () => void }) {
  const query = useQuery(createCloudVoicesQueryOptions());
  const status = useSubscriptionStore((s) => s.status);
  const plan = useSubscriptionStore((s) => (s.status === 'active' ? s.plan : null));
  const refresh = useSubscriptionStore((s) => s.refresh);
  const identity = useCloudIdentity().kind;
  // The source on show. It follows the saved voice, set while rendering so
  // the cards and the pane get it in the same render as the voice.
  const [shown, setShown] = useState(source);
  const [followed, setFollowed] = useState(source);
  if (followed !== source) {
    setFollowed(source);
    setShown(source);
  }
  // An older server answers with no voices at all: the card stays shut.
  const noVoices = query.data === null;
  const cannotBuy = !plan && !CAN_SELL_PLANS;
  const reader = {
    status,
    identity: identity === 'account' || identity === 'guest' ? ('held' as const) : identity,
    canSell: CAN_SELL_PLANS,
  };
  const pane = cloudPaneView(reader);

  useEffect(() => {
    if (status === 'none' && source === 'cloud') selectDevice();
  }, [status, source, selectDevice]);

  // A plan arriving while the plans are on show (bought there, restored, or
  // confirmed a moment late) is what was being waited for: the voice goes to
  // the cloud. Looking at Cloud with a plan in hand means nothing else.
  useEffect(() => {
    if (plan && shown === 'cloud' && source === 'device') landOnCloud(plan);
  }, [plan, shown, source]);

  const selectCloud = useCallback(() => {
    if (plan) landOnCloud(plan);
    else if (CAN_SELL_PLANS) setShown('cloud');
  }, [plan]);

  const showDevice = useCallback(() => {
    setShown('device');
    selectDevice();
  }, [selectDevice]);

  const retry = useCallback(() => void refresh(), [refresh]);

  return {
    shown,
    pane,
    cloudLocked: noVoices || cannotBuy,
    note: cannotBuy && !noVoices ? CLOUD_PLANS_ELSEWHERE : null,
    selectDevice: showDevice,
    selectCloud,
    retry,
  };
}
