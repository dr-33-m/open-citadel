/**
 * Ask Samwell: a way straight into a conversation with him.
 *
 * A widget layout, under the same rules as `continue-reading.tsx`: only
 * `@expo/ui/swift-ui`, nothing from outside the function body. It names the
 * book in hand when there is one. The field is drawn, not real: a widget
 * cannot take typing, so a tap opens the Samwell page with its composer up.
 * The gold thing is the field's caret.
 */
import { AccessoryWidgetBackground, HStack, Image, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  border,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  padding,
  textCase,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type AskSamwellProps = {
  mode: 'dark' | 'light';
  /** The book in hand, or empty. */
  title: string;
  url: string;
};

const AskSamwell = (given: AskSamwellProps, environment: WidgetEnvironment) => {
  'widget';
  const props: AskSamwellProps = given?.url ? given : { mode: 'dark', title: '', url: '' };
  const link = props.url ? [widgetURL(props.url)] : [];

  if (environment.widgetFamily === 'accessoryCircular') {
    return (
      <ZStack modifiers={[containerBackground('#00000000', 'widget'), ...link]}>
        <AccessoryWidgetBackground />
        <Image systemName="bubble.left" size={22} />
      </ZStack>
    );
  }

  const dark = props.mode !== 'light';
  const c = dark
    ? { bg: '#131313', fg: '#d0c5af', mut: '#8a8378', gold: '#f2ca50', line: '#8a8378' }
    : { bg: '#FDFAF4', fg: '#1C1510', mut: '#6B6050', gold: '#B8861A', line: '#6B6050' };
  const ask = props.title ? `Ask about ${props.title}` : 'Ask Samwell anything';

  return (
    <VStack alignment="leading" spacing={0} modifiers={[containerBackground(c.bg, 'widget'), ...link, frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
      <Text modifiers={[font({ size: 10, weight: 'semibold' }), kerning(1.4), textCase('uppercase'), foregroundStyle(c.mut)]}>Samwell</Text>
      <Text modifiers={[font({ design: 'serif', size: 20, weight: 'medium' }), foregroundStyle(c.fg), lineLimit(2), padding({ top: 10 })]}>{ask}</Text>
      <Spacer />
      <HStack spacing={8} modifiers={[padding({ horizontal: 10, vertical: 9 }), frame({ maxWidth: 10000, alignment: 'leading' }), border({ content: c.line, width: 1 })]}>
        <Rectangle modifiers={[foregroundStyle(c.gold), frame({ width: 2, height: 16 })]} />
        <Text modifiers={[font({ size: 14 }), foregroundStyle(c.mut)]}>Ask him</Text>
        <Spacer />
      </HStack>
    </VStack>
  );
};

export const askSamwellWidget = createWidget('AskSamwell', AskSamwell);
