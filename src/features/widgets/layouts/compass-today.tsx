/**
 * Compass today: the habits that belong to today, which are done, and the
 * main goal's progress.
 *
 * A widget layout, under the same rules as `continue-reading.tsx`: only
 * `@expo/ui/swift-ui`, nothing from outside the function body. The rows are
 * decided in `features/widgets/utils/compass-today`.
 *
 * The one gold thing is the count done in the small and medium sizes, and
 * the main goal's bar in the large, where the count steps back to ink. Done
 * habits go quiet (muted, ticked); the ones still open are in full ink.
 */
import { HStack, Image, Rectangle, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  border,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  monospacedDigit,
  padding,
  textCase,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { TodayMark, TodayRow } from '@/features/widgets/utils/compass-today';

export type CompassTodayProps = {
  mode: 'dark' | 'light';
  /** No active goal: the widget points to Samwell, who sets them. */
  hasGoals: boolean;
  done: number;
  total: number;
  rows: TodayRow[];
  /** The main goal: its progress, when its habits measure it. */
  goal: { title: string; value: number | null; total: number; filled: number } | null;
  url: string;
};

const CompassToday = (given: CompassTodayProps, environment: WidgetEnvironment) => {
  'widget';
  const props: CompassTodayProps = given?.url ? given : { mode: 'dark', hasGoals: false, done: 0, total: 0, rows: [], goal: null, url: '' };
  const link = props.url ? [widgetURL(props.url)] : [];
  const dark = props.mode !== 'light';
  const c = dark
    ? { bg: '#131313', fg: '#d0c5af', mut: '#8a8378', gold: '#f2ca50', track: '#2a2827' }
    : { bg: '#FDFAF4', fg: '#1C1510', mut: '#6B6050', gold: '#B8861A', track: '#EDE5D4' };
  const family = environment.widgetFamily;
  const fill = frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' });
  const background = containerBackground(c.bg, 'widget');

  const label = (text: string) => (
    <Text modifiers={[font({ size: 10, weight: 'semibold' }), kerning(1.4), textCase('uppercase'), foregroundStyle(c.mut), lineLimit(1)]}>{text}</Text>
  );
  const soFar = props.goal?.value != null ? `${props.goal.value} so far` : '';

  if (!props.hasGoals) {
    return (
      <VStack alignment="leading" spacing={4} modifiers={[background, ...link, fill]}>
        {label('Today')}
        <Spacer />
        <Text modifiers={[font({ design: 'serif', size: 20, weight: 'medium' }), foregroundStyle(c.fg)]}>No goals yet</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(2)]}>Set one with Samwell.</Text>
      </VStack>
    );
  }

  const figure = (size: number, color: string) => (
    <Text modifiers={[font({ design: 'serif', size, weight: 'medium' }), foregroundStyle(color)]}>{String(props.done)}</Text>
  );
  const ofDone = props.total === 0 ? 'nothing due today' : `of ${props.total} done`;

  const markView = (mark: TodayMark, done: boolean) => {
    if (mark.kind === 'check') {
      return <Image systemName={mark.done ? 'checkmark.square.fill' : 'square'} size={15} color={c.mut} />;
    }
    if (mark.kind === 'count') {
      return <Text modifiers={[font({ size: 12, weight: 'medium' }), monospacedDigit(), foregroundStyle(done ? c.mut : c.fg), lineLimit(1)]}>{mark.text}</Text>;
    }
    const boxes = [];
    for (let i = 1; i <= mark.max; i += 1) {
      boxes.push(
        <Rectangle
          key={String(i)}
          modifiers={[foregroundStyle(i <= mark.value ? c.mut : '#00000000'), frame({ width: 8, height: 8 }), border({ content: c.mut, width: 1 })]}
        />,
      );
    }
    return <HStack spacing={3}>{boxes}</HStack>;
  };

  const row = (item: TodayRow) => (
    <HStack key={item.id} spacing={8}>
      {item.time ? <Text modifiers={[font({ size: 13 }), monospacedDigit(), foregroundStyle(c.mut)]}>{item.time}</Text> : null}
      <Text modifiers={[font({ size: family === 'systemMedium' ? 13 : 14, weight: item.done ? 'regular' : 'semibold' }), foregroundStyle(item.done ? c.mut : c.fg), lineLimit(1)]}>
        {item.title}
      </Text>
      <Spacer />
      {markView(item.mark, item.done)}
    </HStack>
  );

  if (family === 'systemSmall') {
    return (
      <VStack alignment="leading" spacing={0} modifiers={[background, ...link, fill]}>
        {label('Today')}
        <Spacer />
        {figure(44, c.gold)}
        <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(1)]}>{ofDone}</Text>
        <Spacer />
        {props.goal ? (
          <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(c.fg), lineLimit(1)]}>{props.goal.title}</Text>
        ) : null}
        {soFar ? <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(1)]}>{soFar}</Text> : null}
      </VStack>
    );
  }

  if (family === 'systemMedium') {
    return (
      <HStack alignment="top" spacing={16} modifiers={[background, ...link, fill]}>
        <VStack alignment="leading" spacing={0} modifiers={[frame({ minWidth: 78, maxWidth: 78, maxHeight: 10000, alignment: 'topLeading' })]}>
          {label('Today')}
          <Spacer />
          {figure(44, c.gold)}
          <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(2)]}>{ofDone}</Text>
        </VStack>
        <VStack alignment="leading" spacing={9}>
          {props.rows.slice(0, 4).map(row)}
          <Spacer />
        </VStack>
      </HStack>
    );
  }

  // Large: the day as a list, the main goal under it.
  const segments = [];
  for (let i = 0; i < (props.goal?.total ?? 0); i += 1) {
    segments.push(<Rectangle key={String(i)} modifiers={[foregroundStyle(i < (props.goal?.filled ?? 0) ? c.gold : c.track), frame({ maxWidth: 10000, minHeight: 14, maxHeight: 14 })]} />);
  }
  return (
    <VStack alignment="leading" spacing={0} modifiers={[background, ...link, fill]}>
      <HStack alignment="firstTextBaseline">
        {label('Today')}
        <Spacer />
        <HStack alignment="firstTextBaseline" spacing={6}>
          {figure(28, c.fg)}
          <Text modifiers={[font({ size: 13 }), foregroundStyle(c.mut)]}>{ofDone}</Text>
        </HStack>
      </HStack>
      <VStack alignment="leading" spacing={14} modifiers={[padding({ top: 18 })]}>
        {props.rows.map(row)}
      </VStack>
      <Spacer />
      {props.goal ? (
        <VStack alignment="leading" spacing={8}>
          {label('Main goal')}
          <HStack alignment="firstTextBaseline">
            <Text modifiers={[font({ design: 'serif', size: 22, weight: 'medium' }), foregroundStyle(c.fg), lineLimit(1)]}>{props.goal.title}</Text>
            <Spacer />
            <Text modifiers={[font({ size: 13 }), foregroundStyle(c.mut)]}>{soFar}</Text>
          </HStack>
          {segments.length > 0 ? <HStack spacing={4}>{segments}</HStack> : null}
        </VStack>
      ) : null}
    </VStack>
  );
};

export const compassTodayWidget = createWidget('CompassToday', CompassToday);
