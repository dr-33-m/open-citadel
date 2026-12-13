import { cloudVoiceKey } from 'samwell-shared';

import { useCloudVoiceInUse } from '@/features/tts/hooks/use-cloud-voice-in-use';
import { boxContents, versionInfo } from '@/features/tts/utils/cloud-voice-cards';
import { landingForMaker, landingForModel, selectionKey } from '@/features/tts/utils/cloud-voices';
import { voiceTiers } from '@/features/tts/utils/voice-tiers';
import { useSettingsStore } from '@/stores/settings';

/**
 * The cloud pane's state and its choices: kind of voice, version, voice.
 *
 * The catalogue comes from the server (the plan preview's `voices`, through
 * TanStack Query), and nothing here prices anything: Neurons a chapter and
 * hours a month arrive as figures. Every plan has every voice, so nothing is
 * locked: each kind and version says how long the reader's month lasts on it,
 * and the rest of what it costs is behind its "i".
 *
 * Every choice writes the active voice and so also the remembered cloud one
 * (`setTtsVoice`), which is what choosing Cloud again comes back to. Each
 * version's last choice is remembered too (`ttsCloudPicks`), so going back to
 * a kind lands on the voice chosen in it, not on its default.
 */
export function useCloudVoicePane({
  cloudOnly = false,
}: {
  /** Chosen for a book being heard: the cloud choice, never pulling a reader's read-aloud off the phone (`setTtsCloudVoice`). */
  cloudOnly?: boolean;
} = {}) {
  const { figures, plan, selection } = useCloudVoiceInUse();
  const picks = useSettingsStore((s) => s.ttsCloudPicks);
  const setTtsVoice = useSettingsStore((s) => s.setTtsVoice);
  const setTtsCloudVoice = useSettingsStore((s) => s.setTtsCloudVoice);

  // Without a plan there is nothing to choose.
  const models = plan ? (figures?.models ?? []) : [];
  const defaultModelId = plan ? (figures?.byPlan[plan]?.defaultModelId ?? null) : null;
  const choose = (key: string) => void (cloudOnly ? setTtsCloudVoice(key) : setTtsVoice(key));

  // Plain functions: the React Compiler memoises them, and hand-written
  // memoisation over values derived each render only stopped it doing so.
  const chooseMaker = (maker: string) => {
    const landing = landingForMaker(models, maker, defaultModelId, picks);
    if (landing) choose(selectionKey(landing));
  };

  const chooseModel = (modelId: string) => {
    const model = models.find((candidate) => candidate.id === modelId);
    if (!model) return;
    // The voice last chosen on it, or the one in hand where the two share
    // voices (Gemini's two models do), or its default.
    choose(cloudVoiceKey(model.id, landingForModel(model, selection?.voice ?? null, picks)));
  };

  const chooseVoice = (voice: string) => {
    if (selection) choose(cloudVoiceKey(selection.model.id, voice));
  };

  const contents = boxContents(models, selection, defaultModelId, picks, plan);

  return {
    tiers: voiceTiers(models, plan),
    content: contents.find((content) => content.maker === selection?.model.maker) ?? null,
    info: Object.fromEntries(models.map((model) => [model.id, versionInfo(model, plan, models)])),
    chooseMaker,
    chooseModel,
    chooseVoice,
  };
}
