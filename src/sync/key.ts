/** Where this device keeps its backup switch and last agreed state (read at start-up without loading the engine). */
export const BACKUP_KEY = 'landas.backup.v1';
/** Set when backup stopped without this device asking (turned off on another device, or another account). */
export const BACKUP_STOPPED_KEY = 'landas.backup.stopped';

/** Loads the backup engine only on devices where backup is on. */
export function startBackupIfOn(): void {
  try {
    if (!localStorage.getItem(BACKUP_KEY)) return;
  } catch {
    return;
  }
  void import('./engine').then((e) => e.start());
}
