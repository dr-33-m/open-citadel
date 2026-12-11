/** The reader's connected services. Keyed by account, so signing out cannot show another's. */
export const connectorKeys = {
  all: ['connectors'] as const,
  status: (accountId: string) => [...connectorKeys.all, accountId] as const,
};
