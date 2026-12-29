import { View } from "react-native";
import { ScrollView } from "react-native-gesture-handler";

import { Info, Lock } from "@/components/icons";
import { RowFade, type FadeSurface } from "@/components/scroll-fades";
import { ThemedText } from "@/components/themed-text";
import { Touchable } from "@/components/ui/touchable";
import { useThemeTokens } from "@/hooks/use-theme-tokens";
import { cn } from "@/lib/cn";

/**
 * One option of a choice: the value it sets, and what it is called.
 *
 * `locked` draws it shut, with a lock and the line given (the plan that
 * opens it, say). It still answers a press, with `onChange`, because the way
 * through a lock is the caller's to offer.
 *
 * `detail` is a second, smaller line under the name, for what is worth
 * knowing before it is chosen (how long a voice lasts).
 */
export type Choice<T> = { value: T; label: string; locked?: string | null; detail?: string | null };

type ChoiceChipsProps<T> = {
  label?: string;
  /** A line under the label saying what the choice does. */
  hint?: string;
  choices: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  /** The ground the row sits on, so its fade blends. Sheets are `popover`. */
  surface?: FadeSurface;
  /** Horizontal inset: the sheet gutter by default, the page gutter on a screen, none inside a padded card. */
  gutter?: "sheet" | "page" | "none";
  /** Share the row's width between the choices instead of scrolling, for a few that always fit. */
  fill?: boolean;
  /**
   * Draws a circled "i" at the end of each chip, and opens what there is to
   * know about that choice: the same mark as on the on-device and cloud
   * cards. Pressing it does not choose the chip.
   */
  onInfo?: (value: T) => void;
};

/** The second line of a chip: the label's face, a step smaller. */
const SECOND_LINE = { fontSize: 9, lineHeight: 12 } as const;

/**
 * One setting, as a row of square chips: the chosen one lifted on a card with
 * its label in gold, the rest flat on the track. The same vocabulary as the
 * Library's switch and the chat / Compass switch, at the size of a label.
 *
 * Scrolls sideways when the choices run past the sheet, with the row fade
 * saying so.
 */
export function ChoiceChips<T extends string | number | null>({
  label,
  hint,
  choices,
  value,
  onChange,
  surface = "popover",
  gutter = "sheet",
  fill = false,
  onInfo,
}: ChoiceChipsProps<T>) {
  const pad = gutter === "sheet" ? "px-4" : gutter === "page" ? "px-6" : "px-0";
  const tokens = useThemeTokens();
  // Chips that share the row are as wide as the row lets them be, so padding
  // only takes room from the label: three across on a narrow phone broke
  // "SUPERTONIC" onto a second line. The label gets that room back, and is
  // drawn a little smaller before it is ever broken.
  const snug = fill && !onInfo;
  const chips = choices.map((choice) => {
    const selected = choice.value === value;
    return (
      <Touchable
        key={String(choice.value)}
        className={cn(
          "min-h-10 justify-center border",
          snug ? "px-1.5" : "px-3.5",
          fill && "flex-1 items-center",
          // Room for the "i", so a long label never runs under it.
          onInfo && "pr-9",
          selected
            ? "border-primary bg-card shadow-sm"
            : "border-border bg-muted",
        )}
        onPress={selected ? undefined : () => onChange(choice.value)}
        haptic="select"
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={
          choice.locked
            ? `${choice.label}, with ${choice.locked}`
            : [choice.label, choice.detail].filter(Boolean).join(', ')
        }
      >
        {choice.locked ? (
          <View className={cn("py-1", fill && "items-center")}>
            <View className="flex-row items-center gap-1">
              <Lock size={11} color={tokens["--color-muted-foreground"]} />
              <ThemedText type="labelSm" color={tokens["--color-muted-foreground"]}>
                {choice.label}
              </ThemedText>
            </View>
            <ThemedText type="labelSm" color={tokens["--color-muted-foreground"]} style={SECOND_LINE}>
              {choice.locked}
            </ThemedText>
          </View>
        ) : (
          <View className={cn(choice.detail && "py-1", fill && "items-center")}>
            <ThemedText
              type="labelSm"
              color={
                selected ? tokens["--color-primary"] : tokens["--color-foreground"]
              }
              numberOfLines={snug ? 1 : undefined}
              adjustsFontSizeToFit={snug}
              minimumFontScale={0.8}
            >
              {choice.label}
            </ThemedText>
            {choice.detail ? (
              <ThemedText type="labelSm" color={tokens["--color-muted-foreground"]} style={SECOND_LINE}>
                {choice.detail}
              </ThemedText>
            ) : null}
          </View>
        )}
        {onInfo ? (
          // The chip's whole height at its end, so the mark is easy to hit
          // without being drawn any larger than on the cards.
          <Touchable
            className="absolute bottom-0 right-0 top-0 w-9 items-center justify-center"
            onPress={() => onInfo(choice.value)}
            haptic="tap"
            accessibilityRole="button"
            accessibilityLabel={`About ${choice.label}`}
          >
            <Info size={15} color={tokens["--color-muted-foreground"]} />
          </Touchable>
        ) : null}
      </Touchable>
    );
  });
  return (
    <View className="gap-2">
      {label ? (
        <View className={cn("gap-0.5", pad)}>
          <ThemedText type="labelSm" color={tokens["--color-muted-foreground"]}>
            {label}
          </ThemedText>
          {hint ? (
            <ThemedText
              type="bodySm"
              color={tokens["--color-muted-foreground"]}
            >
              {hint}
            </ThemedText>
          ) : null}
        </View>
      ) : null}
      {fill ? (
        <View className={cn("flex-row gap-2", pad)}>{chips}</View>
      ) : (
        <RowFade surface={surface}>
          {/* RNGH's ScrollView, not RN's: in a sheet, the sheet's own drag
              takes a plain ScrollView's sideways swipe on Android, and the
              row draws but never moves (the tag rows had the same bug). */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName={cn("gap-2", pad)}
          >
            {chips}
          </ScrollView>
        </RowFade>
      )}
    </View>
  );
}
