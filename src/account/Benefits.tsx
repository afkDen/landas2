import { m } from '../i18n/paraglide/messages.js';
import { Rows, Section } from '../ui/Page';

/** What signing in adds: the four things that need an account, each with the reason in one line. */
export function AccountGives() {
  return (
    <Section title={m.share_account_gives()} id="acct-gives">
      <Rows rows={[
        { key: 'report', icon: 'report', tone: 'ok', title: m.share_account_reports(), sub: m.share_account_reports_sub() },
        { key: 'hatid', icon: 'share', tone: 'ok', title: m.share_account_hatid(), sub: m.share_account_hatid_sub() },
        { key: 'backup', icon: 'save', tone: 'ok', title: m.share_account_backup(), sub: m.share_account_backup_sub() },
        { key: 'check', icon: 'eye', tone: 'ok', title: m.share_account_check(), sub: m.share_account_check_sub() },
      ]} />
    </Section>
  );
}

/** What works for everyone, so nobody signs in only to find their way. */
export function WithoutAccount() {
  return (
    <Section title={m.share_account_without()} id="acct-without">
      <Rows rows={[
        { key: 'map', icon: 'navigate', title: m.share_account_free_map(), sub: m.share_account_free_map_sub() },
        { key: 'needs', icon: 'profile-standard', title: m.share_account_free_needs(), sub: m.share_account_free_needs_sub() },
        { key: 'offline', icon: 'download', title: m.share_account_free_offline(), sub: m.share_account_free_offline_sub() },
      ]} />
    </Section>
  );
}
