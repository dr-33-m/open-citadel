/**
 * What the cloud pane draws: the voice boxes as tabs, a box's versions as
 * chips, how long the reader's month of Neurons lasts on each, and what a
 * version's "i" opens.
 *
 * Every plan has every voice, so nothing here is ever locked. What differs is
 * how far a month goes, which is why each tab and chip says its hours before
 * it is chosen: the dearest voice lasts under an hour on the cheapest plan.
 *
 * Nothing here prices anything. Neurons and hours arrive from the server as
 * figures.
 *
 * Pure, so it can be tested on its own.
 */
import {
  CHAPTER_CHARACTERS,
  CHARACTERS_PER_SECOND,
  type PlanId,
  type VoiceModelView,
} from 'samwell-shared';

import { landingForMaker, type CloudSelection } from '@/features/tts/utils/cloud-voices';
import { CLOUD_SPEED_FIXED } from '@/features/tts/utils/voice-copy';
import { listeningTime } from '@/utils/format';

/** Hours a month of Neurons buys on a voice: on this plan, or the server's own figure. */
export function hoursOn(model: VoiceModelView, plan: PlanId | null): number | null {
  return (plan ? model.hoursByPlan[plan] : null) ?? model.hours;
}

/**
 * How long a month lasts across some voices, short enough for a tab: "60 H",
 * "2.4-3.7 H", "54 MIN-1.9 H". Null when none of them has a figure.
 */
export function listeningSpan(models: readonly VoiceModelView[], plan: PlanId | null): string | null {
  const hours = models.map((model) => hoursOn(model, plan)).filter((value): value is number => value != null);
  if (hours.length === 0) return null;
  const least = listeningTime(Math.min(...hours));
  const most = listeningTime(Math.max(...hours));
  if (least.short === most.short) return least.short;
  // One unit is said once: "2.4-3.7 H", not "2.4 H-3.7 H".
  const sameUnit = least.short.split(' ')[1] === most.short.split(' ')[1];
  return `${sameUnit ? least.value : least.short}\u2013${most.short}`;
}

/** One voice box: who makes the voices, and how long the reader's month lasts on them. */
export interface VoiceBox {
  maker: string;
  /** As its tab reads: "ELEVENLABS". */
  label: string;
  /** "54 MIN-1.9 H", under the name. */
  time: string | null;
}

/** The voice boxes in catalogue order. */
export function voiceBoxes(models: readonly VoiceModelView[], plan: PlanId | null): VoiceBox[] {
  const makers = [...new Set(models.map((model) => model.maker))];
  return makers.map((maker) => ({
    maker,
    label: maker.toUpperCase(),
    time: listeningSpan(models.filter((model) => model.maker === maker), plan),
  }));
}

/** One version of a voice box, as its chip reads: its name, and how long a month lasts on it. */
export interface VoiceVersion {
  value: string;
  label: string;
  detail: string | null;
}

/**
 * A box's versions as chips, named by what tells them apart: "Gemini Flash
 * Lite" and "Gemini Flash" are FLASH LITE and FLASH under Google. A box with
 * one version has nothing to choose, and gets no chips.
 */
export function voiceVersions(models: readonly VoiceModelView[], plan: PlanId | null): VoiceVersion[] {
  if (models.length < 2) return [];
  const firstWords = new Set(models.map((model) => model.label.split(' ')[0]));
  const shared = firstWords.size === 1 ? `${[...firstWords][0]} ` : '';
  return models.map((model) => ({
    value: model.id,
    label: (shared && model.label.startsWith(shared) ? model.label.slice(shared.length) : model.label).toUpperCase(),
    detail: listeningSpan([model], plan),
  }));
}

/** What one voice box's pane shows: the version in hand, its voice, and the versions to choose between. */
export interface BoxContent {
  maker: string;
  model: VoiceModelView;
  voice: string;
  versions: VoiceVersion[];
}

/**
 * A pane for every voice box, in catalogue order, so the panes
 * can be kept and trade places instead of being rebuilt. The chosen box shows
 * the selection. Each other box shows where choosing it would land (the
 * version and voice last chosen in it, else the plan's default when it is one
 * of the box's, its first version otherwise, on that version's default
 * voice), so the pane is already right when its tab is pressed.
 */
export function boxContents(
  models: readonly VoiceModelView[],
  selection: CloudSelection | null,
  defaultModelId: string | null,
  picks: readonly string[] = [],
  plan: PlanId | null = null,
): BoxContent[] {
  const makers = [...new Set(models.map((model) => model.maker))];
  const contents: BoxContent[] = [];
  for (const maker of makers) {
    const landing = selection?.model.maker === maker ? selection : landingForMaker(models, maker, defaultModelId, picks);
    if (!landing) continue;
    contents.push({
      maker,
      model: landing.model,
      voice: landing.voice,
      versions: voiceVersions(models.filter((candidate) => candidate.maker === maker), plan),
    });
  }
  return contents;
}

/** One figure of what a voice costs: a number, its unit, and what it is measured over. */
export interface CloudFigure {
  key: 'hours' | 'chapter';
  /** "≈ 22": an estimate, and it says so. */
  value: string;
  unit: string;
  label: string;
}

/** A month in hours and a chapter in Neurons, each only when the server sent a figure. */
export function cloudFigures(model: VoiceModelView, plan: PlanId | null): CloudFigure[] {
  const figures: CloudFigure[] = [];
  const hours = hoursOn(model, plan);
  if (hours != null) {
    const time = listeningTime(hours);
    figures.push({ key: 'hours', value: `≈ ${time.value}`, unit: time.unit, label: 'A MONTH' });
  }
  const credits = model.chapterCredits;
  if (credits != null) {
    figures.push({
      key: 'chapter',
      value: `≈ ${credits.toLocaleString('en-US')}`,
      unit: credits === 1 ? 'Neuron' : 'Neurons',
      label: 'A CHAPTER',
    });
  }
  return figures;
}

/** How long the chapter the estimates are drawn against takes to hear, in minutes. */
const CHAPTER_MINUTES = Math.round(CHAPTER_CHARACTERS / CHARACTERS_PER_SECOND / 60);

/** What a version's "i" opens: who makes it, what it is like, its figures, and how to read them. */
export interface VersionInfo {
  label: string;
  title: string;
  line: string;
  figures: CloudFigure[];
  points: string[];
}

export function versionInfo(model: VoiceModelView, plan: PlanId | null): VersionInfo {
  const figures = cloudFigures(model, plan);
  const points: string[] = [];
  if (figures.some((figure) => figure.key === 'hours')) {
    points.push('The time is what a whole month of Neurons buys on this voice.');
  }
  if (figures.some((figure) => figure.key === 'chapter')) {
    points.push(`A chapter is about ${CHAPTER_MINUTES} minutes of listening.`);
  }
  if (!model.speedSupported) points.push(CLOUD_SPEED_FIXED);
  return { label: model.maker.toUpperCase(), title: model.label, line: model.description, figures, points };
}
