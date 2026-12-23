/**
 * The Reading days widget: the run as a figure, the week as squares.
 *
 * A widget layout, under the same rules as `continue-reading.tsx`: only
 * `@expo/ui/swift-ui`, nothing from outside the function body. The figures
 * are decided in `features/widgets/utils/reading-run` and arrive as props;
 * this only draws them.
 *
 * Gold is the read days. A missed day is an empty hairline square, and today
 * while still unread is an outlined square in the foreground, so the strip
 * says "not yet" rather than "missed".
 */
import { HStack, Rectangle, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  border,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  opacity,
  textCase,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

import type { WeekDay } from '@/features/widgets/utils/reading-run';

export type ReadingDaysProps = {
  mode: 'dark' | 'light';
  run: number;
  caption: string;
  week: WeekDay[];
  url: string;
};

const ReadingDays = (given: ReadingDaysProps) => {
  'widget';
  // No props before the app's first push (the gallery preview, the system
  // placeholder): an empty week rather than a thrown error and a red box.
  const empty: WeekDay = { initial: ' ', state: 'missed', strength: 1 };
  const props: ReadingDaysProps = given?.week
    ? given
    : { mode: 'dark', run: 0, caption: 'Start a run today', week: [empty, empty, empty, empty, empty, empty, empty], url: '' };
  const link = props.url ? [widgetURL(props.url)] : [];
  const dark = props.mode !== 'light';
  const c = dark
    ? { bg: '#131313', fg: '#d0c5af', mut: '#8a8378', gold: '#f2ca50', line: '#3a3732' }
    : { bg: '#F5EEE0', fg: '#1C1510', mut: '#6B6050', gold: '#B8861A', line: '#cdbf9f' };

  const square = (day: WeekDay, index: number) => (
    <VStack key={String(index)} spacing={4}>
      <Text modifiers={[font({ size: 8, weight: 'semibold' }), foregroundStyle(day.state === 'today' ? c.fg : c.mut)]}>{day.initial}</Text>
      {day.state === 'read' ? (
        <Rectangle modifiers={[foregroundStyle(c.gold), opacity(day.strength), frame({ width: 15, height: 18 })]} />
      ) : (
        <Rectangle
          modifiers={[
            foregroundStyle('#00000000'),
            frame({ width: 15, height: 18 }),
            border({ content: day.state === 'today' ? c.fg : c.line, width: 1 }),
          ]}
        />
      )}
    </VStack>
  );

  return (
    <VStack alignment="leading" spacing={0} modifiers={[containerBackground(c.bg, 'widget'), ...link]}>
      <Text modifiers={[font({ size: 10, weight: 'semibold' }), kerning(1.1), textCase('uppercase'), foregroundStyle(c.mut)]}>Days read</Text>
      <Text modifiers={[font({ design: 'serif', size: 46, weight: 'medium' }), foregroundStyle(c.fg)]}>{String(props.run)}</Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(1)]}>{props.caption}</Text>
      <Spacer />
      <HStack spacing={5}>{props.week.map(square)}</HStack>
    </VStack>
  );
};

export const readingDaysWidget = createWidget('ReadingDays', ReadingDays);
