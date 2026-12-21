import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getMe, type Me } from '../../account/api';
import { m, useLocale } from '../../i18n';
import { listAreas } from '../../offline/db';
import { spokenFor } from '../../profiles/spoken';
import { isOn, useBackupStatus } from '../../sync/engine';
import { Icon } from '../../ui/Icon';
import { NeedsRow } from '../../ui/NeedsRow';
import { Col, Page, PageGrid, Rows, Section } from '../../ui/Page';
import { savedName, useActiveProfile } from '../active-profile';
import { useDisplay } from '../display';
import './hubs.css';

const End = ({ children }: { children: string }) => (
  <span className="end">
    {children}
    <Icon name="chevron-right" className="chev" />
  </span>
);

/**
 * You tab: your needs, then each group of settings with what it is set to now, and beside them the account in plain
 * words (what it gives, or who you are) and the pages about LANDAS.
 */
export function Component() {
  const profile = useActiveProfile();
  const display = useDisplay();
  const locale = useLocale();
  const [areas, setAreas] = useState(0);
  useEffect(() => {
    void listAreas().then((list) => setAreas(list.length), () => undefined);
  }, []);
  const theme = { auto: m.settings_theme_auto, light: m.settings_theme_light, dark: m.settings_theme_dark, night: m.settings_theme_night };
  const size = display.doubleText ? m.settings_extra() : display.largerText ? m.settings_text_label() : m.settings_regular();
  const spoken = spokenFor(display, profile.base);
  const alerts = spoken.voice || spoken.haptics;

  return (
    <Page title={m.shell_you_title()} lead={m.shell_you_lead()}>
      <PageGrid>
        <Col>
          <Section title={m.shell_needs_label()} id="you-needs">
            <NeedsRow profile={profile} name={savedName(profile)} />
          </Section>
          <Section title={m.shell_you_settings()} id="you-settings">
            <Rows rows={[
              {
                key: 'look', icon: 'sun', tone: 'ok', title: m.share_set_look(), sub: `${theme[display.theme]()} · ${size}`,
                to: '/settings#set-look',
              },
              {
                key: 'language', icon: 'info', tone: 'ok', title: m.settings_language_label(), sub: m.settings_language_hint(),
                end: <End>{locale === 'fil' ? m.settings_language_fil() : m.settings_language_en()}</End>, to: '/settings#set-language',
              },
              {
                key: 'alerts', icon: 'voice', tone: 'ok', title: m.settings_guidance(), sub: m.share_you_alerts(),
                end: <End>{alerts ? m.share_you_on() : m.share_you_off()}</End>, to: '/settings#set-alerts',
              },
              {
                key: 'offline', icon: 'download', tone: 'ok', title: m.offline_title(), sub: m.shell_sub_offline(),
                end: areas > 0 ? <End>{m.share_you_on()}</End> : undefined, to: '/offline',
              },
              { key: 'settings', icon: 'settings', title: m.route_settings(), sub: m.share_you_all(), to: '/settings' },
            ]} />
          </Section>
        </Col>
        <Col>
          <Section title={m.shell_you_account()} id="you-account">
            <AccountCard />
          </Section>
          <Section title={m.shell_you_about()} id="you-about">
            <Rows rows={[
              { key: 'coverage', icon: 'checked-partly', title: m.route_about_coverage(), sub: m.shell_sub_coverage(), to: '/about/coverage' },
              { key: 'safety', icon: 'state-ok', title: m.route_safety(), sub: m.shell_sub_safety(), to: '/safety' },
              { key: 'privacy', icon: 'info', title: m.route_privacy(), sub: m.shell_sub_privacy(), to: '/privacy' },
              { key: 'data', icon: 'layers', title: m.route_about_data(), sub: m.shell_sub_data(), to: '/about/data' },
            ]} />
          </Section>
        </Col>
      </PageGrid>
    </Page>
  );
}

/** Signed in: the name others see and the backup. Signed out, or not known yet: what an account adds. */
function AccountCard() {
  const [me, setMe] = useState<Me | null>(null);
  useBackupStatus();
  useEffect(() => {
    let live = true;
    getMe().then((found) => live && setMe(found), () => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (me) {
    return (
      <Rows rows={[
        { key: 'me', icon: 'you', tone: 'ok', title: me.handle, sub: m.share_you_account_sub(), to: '/account' },
        {
          key: 'backup', icon: 'save', tone: 'ok', title: m.settings_backup_label(),
          sub: isOn() ? m.settings_backup_state_on() : m.settings_backup_state_off(), to: '/account/backup',
        },
      ]} />
    );
  }
  return (
    <div className="r2-card hub-account">
      <p>{m.share_you_signed_out()}</p>
      <ul>
        <li><Icon name="report" variant="tint" />{m.share_account_reports()}</li>
        <li><Icon name="share" variant="tint" />{m.share_account_hatid()}</li>
        <li><Icon name="save" variant="tint" />{m.share_account_backup()}</li>
      </ul>
      <div className="hub-account-ways">
        <Link className="r2-btn r2-btn-secondary" to="/signin">{m.settings_signin_new_button()}</Link>
        <Link className="r2-link" to="/signin">{m.settings_signin_title()}</Link>
      </div>
    </div>
  );
}
