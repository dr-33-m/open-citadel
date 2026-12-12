import React, { type ComponentProps } from 'react';
import { View } from 'react-native';
import type { ConnectorId } from 'samwell-shared';

import { ActionButton, ActionButtonRow } from '@/components/action-button';
import { Link, X } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { PrefixIcon } from '@/components/ui/prefix-icon';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { BufferLogo } from '@/features/connectors/components/buffer-logo';
import { NotionLogo } from '@/features/connectors/components/notion-logo';
import { ReadwiseLogo } from '@/features/connectors/components/readwise-logo';
import type { ConnectorCardData } from '@/features/connectors/utils/connector-view';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { asColor } from '@/utils/colors';
import { useCSSVariable } from 'uniwind';

/** Each connector's own mark. */
const ICONS: Record<ConnectorId, ComponentProps<typeof PrefixIcon>['icon']> = {
  buffer: BufferLogo,
  notion: NotionLogo,
  readwise: ReadwiseLogo,
};

type ConnectorCardProps = ConnectorCardData & {
  /** A sign-in is under way, here or on another card, so no second one starts. */
  busy: boolean;
  onConnect: (id: ConnectorId) => void;
  onToggle: (id: ConnectorId, enabled: boolean) => void;
  onDisconnect: (id: ConnectorId) => void;
};

/**
 * One connector: what it is, how it stands, and what can be done about it.
 * Once connected, the switch says whether Samwell may use it.
 */
export function ConnectorCard({ id, label, state, line, busy, onConnect, onToggle, onDisconnect }: ConnectorCardProps) {
  const tokens = useThemeTokens();
  const gold = tokens['--color-primary'];
  const muted = tokens['--color-muted-foreground'];
  // Green is the app's one colour for a good status, as on a private reply's shield.
  const green = asColor(useCSSVariable('--color-success'));
  const switchable = state === 'on' || state === 'off';

  return (
    <Card className="gap-4 p-4">
      <View className="flex-row items-center gap-3">
        <PrefixIcon icon={ICONS[id]} size={40} color={gold} />
        <View className="flex-1 gap-0.5">
          <ThemedText type="bodyMd">{label}</ThemedText>
          <ThemedText type="bodySm" color={muted}>
            {line}
          </ThemedText>
        </View>
        {switchable ? (
          <Switch
            value={state === 'on'}
            onValueChange={(enabled) => onToggle(id, enabled)}
            accessibilityLabel={`Let Samwell use ${label}`}
          />
        ) : null}
      </View>
      <ActionButtonRow>
        {state === 'available' ? (
          <ActionButton icon={Link} tint={gold} label="CONNECT" disabled={busy} onPress={() => onConnect(id)} />
        ) : null}
        {state === 'connecting' ? <ActionButton leading={<Spinner size="sm" />} label="CONNECTING" disabled /> : null}
        {state === 'reconnect' ? (
          <>
            <ActionButton icon={Link} tint={gold} label="CONNECT AGAIN" disabled={busy} onPress={() => onConnect(id)} />
            <ActionButton icon={X} tint={muted} label="DISCONNECT" onPress={() => onDisconnect(id)} />
          </>
        ) : null}
        {switchable ? (
          // Linked: the link is green. A tap asks whether to disconnect.
          <ActionButton
            leading={<Link size={14} color={green} />}
            label="LINKED"
            accessibilityLabel={`Linked to ${label}. Double tap to disconnect.`}
            onPress={() => onDisconnect(id)}
          />
        ) : null}
      </ActionButtonRow>
    </Card>
  );
}
