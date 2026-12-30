/**
 * The Reading days widget: how many of the last seven days were read, and
 * the week as squares.
 *
 * A widget layout, under the same rules as `continue-reading.tsx`: only
 * `@expo/ui/swift-ui`, nothing from outside the function body. The figures
 * are decided in `features/widgets/utils/reading-week` and arrive as props;
 * this only draws them.
 *
 * Gold is today, once read. Earlier read days are solid in the muted ink, a
 * missed day is a faint square, and today while still unread is outlined, so
 * the strip says "not yet" rather than "missed". On the Lock Screen the
 * system tints everything one colour, so read and missed are told apart by
 * strength instead.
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
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { WeekDayState } from '@/features/widgets/utils/reading-week';

export type ReadingDaysProps = {
  mode: 'dark' | 'light';
  /** Read days among the last seven. */
  count: number;
  /** The seven days ending today, oldest first. */
  week: WeekDayState[];
  url: string;
};

const ReadingDays = (given: ReadingDaysProps, environment: WidgetEnvironment) => {
  'widget';
  // No props before the app's first push (the gallery preview, the system
  // placeholder): an empty week rather than a thrown error and a red box.
  const props: ReadingDaysProps = given?.week
    ? given
    : { mode: 'dark', count: 0, week: ['missed', 'missed', 'missed', 'missed', 'missed', 'missed', 'today-open'], url: '' };
  const link = props.url ? [widgetURL(props.url)] : [];
  const caption = 'of the last 7 days';

  // ── Lock Screen ──
  if (environment.widgetFamily === 'accessoryInline') {
    return <Text modifiers={[containerBackground('#00000000', 'widget'), ...link]}>{`${props.count} ${caption}`}</Text>;
  }
  if (environment.widgetFamily === 'accessoryRectangular') {
    const tint = (state: WeekDayState, index: number) => (
      <Rectangle
        key={String(index)}
        modifiers={[
          foregroundStyle(state === 'today-open' ? '#00000000' : '#FFFFFF'),
          opacity(state === 'missed' ? 0.3 : 1),
          frame({ maxWidth: 10000, minHeight: 16, maxHeight: 16 }),
          ...(state === 'today-open' ? [border({ content: '#FFFFFF', width: 1 })] : []),
        ]}
      />
    );
    return (
      <VStack alignment="leading" spacing={6} modifiers={[containerBackground('#00000000', 'widget'), ...link]}>
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), lineLimit(1)]}>{`${props.count} ${caption}`}</Text>
        <HStack spacing={4}>{props.week.map(tint)}</HStack>
      </VStack>
    );
  }

  const dark = props.mode !== 'light';
  const c = dark
    ? { bg: '#131313', fg: '#d0c5af', mut: '#8a8378', read: '#8a8378', gold: '#f2ca50', missed: '#2a2827' }
    : { bg: '#FDFAF4', fg: '#1C1510', mut: '#6B6050', read: '#6B6050', gold: '#B8861A', missed: '#EDE5D4' };

  const fillOf = (state: WeekDayState) =>
    state === 'today-read' ? c.gold : state === 'read' ? c.read : state === 'missed' ? c.missed : '#00000000';

  const square = (state: WeekDayState, index: number) => (
    <Rectangle
      key={String(index)}
      modifiers={[
        foregroundStyle(fillOf(state)),
        frame({ maxWidth: 10000, minHeight: 22, maxHeight: 22 }),
        ...(state === 'today-open' ? [border({ content: c.mut, width: 1 })] : []),
      ]}
    />
  );

  return (
    <VStack alignment="leading" spacing={0} modifiers={[containerBackground(c.bg, 'widget'), ...link]}>
      <Text modifiers={[font({ size: 10, weight: 'semibold' }), kerning(1.4), textCase('uppercase'), foregroundStyle(c.mut)]}>Days read</Text>
      <Text modifiers={[font({ design: 'serif', size: 44, weight: 'medium' }), foregroundStyle(c.fg)]}>{String(props.count)}</Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(1)]}>{caption}</Text>
      <Spacer />
      <HStack spacing={4}>{props.week.map(square)}</HStack>
    </VStack>
  );
};

export const readingDaysWidget = createWidget('ReadingDays', ReadingDays);
