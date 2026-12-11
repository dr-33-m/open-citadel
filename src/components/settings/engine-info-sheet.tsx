import { InfoSheet } from '@/components/info-sheet';
import { ENGINE_INFO, type EngineMode } from '@/features/settings/utils/engine-info';

export type { EngineMode };

/** What the "i" on Samwell's on-device and cloud cards opens. */
export function EngineInfoSheet({ mode, onClose }: { mode: EngineMode | null; onClose: () => void }) {
  return <InfoSheet visible={mode !== null} onClose={onClose} info={mode ? ENGINE_INFO[mode] : null} />;
}
