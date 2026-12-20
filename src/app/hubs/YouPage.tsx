import { savedName, useActiveProfile } from '../../app/active-profile';
import { m } from '../../i18n';
import { Col, Page, PageGrid, Rows, Section } from '../../ui/Page';
import { NeedsRow } from '../../ui/NeedsRow';

/**
 * You tab (shell placeholder until the You screen is rebuilt): your needs first, then settings and account, with the
 * about pages in the side column. Every row says in one line what is behind it.
 */
export function Component() {
  const profile = useActiveProfile();
  return (
    <Page title={m.shell_you_title()} lead={m.shell_you_lead()}>
      <PageGrid>
        <Col>
          <Section title={m.shell_needs_label()} id="you-needs">
            <NeedsRow profile={profile} name={savedName(profile)} />
          </Section>
          <Section title={m.shell_you_settings()} id="you-settings">
            <Rows rows={[
              { key: 'settings', icon: 'settings', title: m.route_settings(), sub: m.shell_sub_settings(), to: '/settings' },
              { key: 'profiles', icon: 'profile-standard', title: m.atlas_home_needs(), sub: m.shell_sub_profiles(), to: '/profiles' },
              { key: 'offline', icon: 'download', title: m.offline_title(), sub: m.shell_sub_offline(), to: '/offline' },
            ]} />
          </Section>
          <Section title={m.shell_you_account()} id="you-account">
            <Rows rows={[{ key: 'account', icon: 'you', tone: 'ok', title: m.route_account(), sub: m.shell_sub_account(), to: '/account' }]} />
          </Section>
        </Col>
        <Col>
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
