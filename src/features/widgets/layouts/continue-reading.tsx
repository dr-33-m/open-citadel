/**
 * The Continue reading widget: the book in hand, one tap back to the page.
 *
 * A widget layout, not a React Native component. The `'widget'` directive
 * makes Babel lift this function into the widget extension's own bundle, so
 * it may use only `@expo/ui/swift-ui` and nothing from outside its own body:
 * no imports from the app, no module constants, no hooks. That is why the
 * palette is spelled out inside it rather than read from `constants/theme`.
 * Everything it shows arrives as props from `services/widgets`.
 *
 * Citadel Frame: square inside (the system rounds the outer edge), the serif
 * for the title, and one gold thing, the progress bar.
 */
import { HStack, Image, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  aspectRatio,
  border,
  clipped,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  padding,
  resizable,
  textCase,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type ContinueReadingProps = {
  mode: 'dark' | 'light';
  /** No book opened yet: the widget invites one instead. */
  empty: boolean;
  title: string;
  author: string;
  /** Whole percent through the book, 0..100. */
  percent: number;
  /** A copy of the cover in the shared widgets folder, or null to draw a plain one. */
  coverUri: string | null;
  /** Where a tap goes: the reader at this book, or the Library. */
  url: string;
};

const ContinueReading = (given: ContinueReadingProps, environment: WidgetEnvironment) => {
  'widget';
  // The gallery preview and the system placeholder render before the app has
  // pushed anything, with no props at all. Drawn as the empty state rather
  // than left to throw, which expo-widgets shows as a red error box.
  const props: ContinueReadingProps = given?.url
    ? given
    : { mode: 'dark', empty: true, title: '', author: '', percent: 0, coverUri: null, url: '' };
  const link = props.url ? [widgetURL(props.url)] : [];
  const dark = props.mode !== 'light';
  const c = dark
    ? { bg: '#131313', card: '#1c1b1b', fg: '#d0c5af', mut: '#8a8378', gold: '#f2ca50', track: '#252525', line: '#2f2d2a' }
    : { bg: '#F5EEE0', card: '#FDFAF4', fg: '#1C1510', mut: '#6B6050', gold: '#B8861A', track: '#EDE5D4', line: '#d8ccb4' };
  const small = environment.widgetFamily === 'systemSmall';

  const label = (text: string) => (
    <Text
      modifiers={[
        font({ size: small ? 9.5 : 11, weight: 'semibold' }),
        kerning(1.1),
        textCase('uppercase'),
        foregroundStyle(c.mut),
        lineLimit(1),
      ]}>
      {text}
    </Text>
  );

  // A square bar with a hard edge. SwiftUI's linear ProgressView has round
  // ends, and a fraction-wide fill needs a GeometryReader the widget runtime
  // does not offer, so the fill is a gradient of fifty flat stops: gold up to
  // the percent, track after it. Equal neighbours blend to themselves, so the
  // only soft step is the one at the edge, 2% wide.
  const bar = () => {
    const stops: string[] = [];
    for (let i = 0; i < 50; i += 1) stops.push(i * 2 < props.percent ? c.gold : c.track);
    return (
      <Rectangle
        modifiers={[
          foregroundStyle({ type: 'linearGradient', colors: stops, startPoint: { x: 0, y: 0.5 }, endPoint: { x: 1, y: 0.5 } }),
          frame({ height: 4, maxWidth: 10000 }),
        ]}
      />
    );
  };

  const cover = (width: number, height: number) =>
    props.coverUri ? (
      <Image
        uiImage={props.coverUri}
        modifiers={[resizable(), aspectRatio({ contentMode: 'fill' }), frame({ width, height }), clipped(), border({ content: c.line, width: 1 })]}
      />
    ) : (
      <ZStack modifiers={[frame({ width, height }), border({ content: c.line, width: 1 })]}>
        <Rectangle modifiers={[foregroundStyle(c.card)]} />
        <Text modifiers={[font({ design: 'serif', size: small ? 10 : 13, weight: 'medium' }), foregroundStyle(c.fg), padding({ all: 6 }), lineLimit(4)]}>
          {props.title}
        </Text>
      </ZStack>
    );

  const percentFigure = (size: number) => (
    <HStack alignment="firstTextBaseline" spacing={1}>
      <Text modifiers={[font({ design: 'serif', size, weight: 'medium' }), foregroundStyle(c.fg)]}>{String(props.percent)}</Text>
      <Text modifiers={[font({ design: 'serif', size: size * 0.55, weight: 'medium' }), foregroundStyle(c.mut)]}>%</Text>
    </HStack>
  );

  const background = containerBackground(c.bg, 'widget');

  if (props.empty) {
    return (
      <VStack alignment="leading" spacing={4} modifiers={[background, ...link, frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
        {label('Continue reading')}
        <Spacer />
        <Text modifiers={[font({ design: 'serif', size: small ? 18 : 22, weight: 'medium' }), foregroundStyle(c.fg)]}>Pick up a book</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(2)]}>The one you are reading shows here.</Text>
      </VStack>
    );
  }

  if (small) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={[background, ...link]}>
        <HStack alignment="bottom" spacing={10}>
          {cover(54, 80)}
          {percentFigure(28)}
          <Spacer />
        </HStack>
        <Spacer />
        <Text modifiers={[font({ design: 'serif', size: 15, weight: 'medium' }), foregroundStyle(c.fg), lineLimit(1)]}>{props.title}</Text>
        <Text modifiers={[font({ size: 11 }), foregroundStyle(c.mut), lineLimit(1), padding({ bottom: 8 })]}>{props.author}</Text>
        {bar()}
      </VStack>
    );
  }

  return (
    <HStack alignment="top" spacing={14} modifiers={[background, ...link]}>
      {cover(88, 132)}
      <VStack alignment="leading" spacing={0}>
        {label('Continue reading')}
        <Text modifiers={[font({ design: 'serif', size: 20, weight: 'medium' }), foregroundStyle(c.fg), lineLimit(2), padding({ top: 6 })]}>
          {props.title}
        </Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(1), padding({ top: 2 })]}>{props.author}</Text>
        <Spacer />
        <HStack modifiers={[padding({ bottom: 6 })]}>
          {percentFigure(22)}
          <Spacer />
        </HStack>
        {bar()}
      </VStack>
    </HStack>
  );
};

export const continueReadingWidget = createWidget('ContinueReading', ContinueReading);
