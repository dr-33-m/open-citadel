import React from 'react';
import { View } from 'react-native';
import type { ConnectorId } from 'samwell-shared';

import { ThemedText } from '@/components/themed-text';
import { ConnectorCard } from '@/features/connectors/components/connector-card';
import { RequestAppButton } from '@/features/connectors/components/request-app-button';
import type { ConnectorCardData } from '@/features/connectors/utils/connector-view';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

type ConnectorListProps = {
  cards: ConnectorCardData[];
  busy: boolean;
  onConnect: (id: ConnectorId) => void;
  onToggle: (id: ConnectorId, enabled: boolean) => void;
  onDisconnect: (id: ConnectorId) => void;
  /** Open an email asking for an app that is not here. */
  onRequest: () => void;
};

/**
 * Every connector there is. A handful, curated, so a plain column rather than
 * a virtualized list.
 */
export function ConnectorList({ cards, onRequest, ...actions }: ConnectorListProps) {
  const tokens = useThemeTokens();
  return (
    <View className="gap-4">
      <ThemedText type="bodySm" color={tokens['--color-muted-foreground']}>
        Samwell can use these for you. He asks before he changes anything.
      </ThemedText>
      {cards.map((card) => (
        <ConnectorCard key={card.id} {...card} {...actions} />
      ))}
      <RequestAppButton onPress={onRequest} />
    </View>
  );
}
