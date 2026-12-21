/** Where a repair is: each group has its own mark, the same on the map and beside its name in the list. */
export type Group = 'open' | 'planned' | 'checking' | 'fixed';
export const MARK: Record<Group, string> = {
  open: 'M12 6.5v7M12 17.2v.3',
  planned: 'M12 7v5l3.2 2.2',
  checking: 'M9.2 9.4a2.9 2.9 0 1 1 4.2 2.6c-.9.5-1.4 1-1.4 2M12 17.2v.3',
  fixed: 'M7 12.4l3.4 3.4L17 9',
};

export function GroupMark({ group }: { group: Group }) {
  return (
    <span className="console-mark" data-group-mark={group} aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d={MARK[group]} /></svg>
    </span>
  );
}
