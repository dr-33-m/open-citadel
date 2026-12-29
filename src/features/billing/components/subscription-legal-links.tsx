import { Linking, View } from "react-native";
import { useCSSVariable } from "uniwind";

import { ThemedText } from "@/components/themed-text";
import { Touchable } from "@/components/ui/touchable";
import { asColor } from "@/utils/colors";

/**
 * Apple's standard EULA. App Review wants a working Terms of Use link on every
 * screen that sells an auto-renewing subscription (guideline 3.1.2), and the
 * same link in the App Store description.
 */
const TERMS_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
const PRIVACY_URL = "https://www.open-citadel.online/privacy";

const open = (url: string) => () => void Linking.openURL(url).catch(() => undefined);

/**
 * The Terms of Use and Privacy Policy row under a plan picker. `leading` puts
 * the paywall's own links in the same row, and the legal two then go by their
 * short names so all four fit.
 */
export function SubscriptionLegalLinks({
  leading = [],
}: {
  leading?: readonly { label: string; onPress: () => void }[];
}) {
  const mutedForeground = useCSSVariable("--color-muted-foreground");
  const color = asColor(mutedForeground);
  const short = leading.length > 0;
  const links = [
    ...leading.map((link) => ({ ...link, name: link.label.toLowerCase(), role: "button" as const })),
    { label: short ? "TERMS" : "TERMS OF USE", name: "terms of use", role: "link" as const, onPress: open(TERMS_URL) },
    { label: short ? "PRIVACY" : "PRIVACY POLICY", name: "privacy policy", role: "link" as const, onPress: open(PRIVACY_URL) },
  ];

  return (
    <View className="flex-row flex-wrap items-center justify-center">
      {links.map(({ label, name, role, onPress }) => (
        <Touchable
          key={label}
          className="px-2.5 py-2"
          onPress={onPress}
          haptic="select"
          accessibilityRole={role}
          accessibilityLabel={name}
        >
          <ThemedText type="labelSm" color={color} className="tracking-[1px]">
            {label}
          </ThemedText>
        </Touchable>
      ))}
    </View>
  );
}
