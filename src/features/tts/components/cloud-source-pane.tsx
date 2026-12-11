import React from 'react';

import { SwitchPanes } from '@/components/switch-panes';
import { PlanCheckCard } from '@/features/billing/components/plan-check-card';
import { CloudVoicePane, type CloudVoicePaneProps } from '@/features/tts/components/cloud-voice-pane';
import { CloudVoicePlans } from '@/features/tts/components/cloud-voice-plans';
import type { CloudPaneView } from '@/features/tts/utils/cloud-voices';

/**
 * Left to right as a reader moves through them: the wait, the plans, and the
 * voices a plan opens. So the voices arrive from the right when one is bought.
 */
const ORDER: readonly CloudPaneView[] = ['checking', 'unreachable', 'plans', 'voices'];

export interface CloudSourcePaneProps {
  view: CloudPaneView;
  voices: CloudVoicePaneProps;
  /** Asks the server again, when it never answered whether a plan is held. */
  onRetry: () => void;
  /** Build what is not showing while it is hidden. See `KeptAlive`. */
  warm?: boolean;
}

/**
 * What is under Cloud: its voices, or what stands in for them until a plan is
 * held. The plans on sale for a reader without one, the same way Samwell's
 * own Cloud page shows them; a quiet card while that is being asked, so a
 * reader who is paying is never shown prices.
 */
export function CloudSourcePane({ view, voices, onRetry, warm = false }: CloudSourcePaneProps) {
  return (
    <SwitchPanes
      order={ORDER}
      value={view}
      warm={warm}
      panes={{
        checking: view === 'checking' ? <PlanCheckCard /> : null,
        unreachable: view === 'unreachable' ? <PlanCheckCard unreachable onRetry={onRetry} /> : null,
        plans: view === 'plans' ? <CloudVoicePlans /> : null,
        voices: view === 'voices' ? <CloudVoicePane {...voices} /> : null,
      }}
    />
  );
}
