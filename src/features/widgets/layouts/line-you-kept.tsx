/**
 * A line you kept: one of the reader's highlights, turning every few hours.
 *
 * A widget layout, under the same rules as `continue-reading.tsx`: only
 * `@expo/ui/swift-ui`, nothing from outside the function body. Which line,
 * and when it turns, is decided in `services/widgets/line-you-kept`.
 *
 * The one gold thing is the ribbon hanging from the top edge, a bookmark
 * left in the page. The system's content margins are off for this widget
 * (`app.json`) so the ribbon can reach the edge; the padding is drawn here.
 */
import { HStack, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  lineSpacing,
  minimumScaleFactor,
  padding,
  textCase,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type LineYouKeptProps = {
  mode: 'dark' | 'light';
  /** No highlights yet: the widget says how to keep one. */
  empty: boolean;
  text: string;
  /** The book's title. */
  title: string;
  /** The chapter the line is in, or empty. */
  chapter: string;
  /** The reader at this highlight. */
  url: string;
};

const LineYouKept = (given: LineYouKeptProps, environment: WidgetEnvironment) => {
  'widget';
  const props: LineYouKeptProps = given?.url ? given : { mode: 'dark', empty: true, text: '', title: '', chapter: '', url: '' };
  const link = props.url ? [widgetURL(props.url)] : [];
  const dark = props.mode !== 'light';
  const c = dark
    ? { bg: '#131313', fg: '#d0c5af', mut: '#8a8378', gold: '#f2ca50' }
    : { bg: '#FDFAF4', fg: '#1C1510', mut: '#6B6050', gold: '#B8861A' };
  const family = environment.widgetFamily;
  const small = family === 'systemSmall';
  const large = family === 'systemLarge';

  const quoteSize = small ? 18 : large ? 24 : 19;
  const quoteLines = small ? 5 : large ? 11 : 3;
  const source = small || !props.chapter ? props.title : `${props.title}, ${props.chapter}`;

  const content = (
    <VStack alignment="leading" spacing={0} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), padding({ all: 16 })]}>
      <HStack modifiers={[padding({ trailing: 18 })]}>
        <Text modifiers={[font({ size: 10, weight: 'semibold' }), kerning(1.4), textCase('uppercase'), foregroundStyle(c.mut), lineLimit(1)]}>
          {small ? 'You kept' : 'A line you kept'}
        </Text>
      </HStack>
      {props.empty ? (
        <VStack alignment="leading" spacing={4} modifiers={[padding({ top: 10 })]}>
          <Text modifiers={[font({ design: 'serif', size: small ? 20 : 22, weight: 'medium' }), foregroundStyle(c.fg)]}>Keep a line</Text>
          <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(3)]}>Highlight a passage as you read and it comes back here.</Text>
        </VStack>
      ) : (
        <Text
          modifiers={[
            font({ design: 'serif', size: quoteSize, weight: 'medium' }),
            foregroundStyle(c.fg),
            lineSpacing(2),
            lineLimit(quoteLines),
            minimumScaleFactor(0.8),
            padding({ top: small ? 10 : 12 }),
          ]}>
          {props.text}
        </Text>
      )}
      <Spacer />
      {props.empty ? null : <Text modifiers={[font({ size: 12 }), foregroundStyle(c.mut), lineLimit(1)]}>{source}</Text>}
    </VStack>
  );

  return (
    <ZStack alignment="topTrailing" modifiers={[containerBackground(c.bg, 'widget'), ...link]}>
      {content}
      <Rectangle modifiers={[foregroundStyle(c.gold), frame({ width: 6, height: 26 }), padding({ trailing: 22 })]} />
    </ZStack>
  );
};

export const lineYouKeptWidget = createWidget('LineYouKept', LineYouKept);
