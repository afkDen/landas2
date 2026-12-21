import { m } from '../i18n';
import { Rows, Section } from '../ui/Page';
import { Info, Topic, Topics } from './Info';

export function Component() {
  return (
    <Info
      title={m.route_privacy()}
      intro={m.atlas_info_local()}
      tip={m.mode_rain_more_privacy()}
      name="privacy"
      side={(
        <Section title={m.share_trust_control()} id="info-control">
          <Rows rows={[
            { key: 'account', icon: 'you', tone: 'ok', title: m.route_account(), sub: m.share_trust_account_sub(), to: '/account' },
            { key: 'device', icon: 'pocket', tone: 'ok', title: m.share_trust_device(), sub: m.share_trust_device_sub(), to: '/settings#set-device' },
          ]} />
        </Section>
      )}
    >
      <Section title={m.share_trust_keep()} id="info-keep">
        <Rows rows={[
          { key: 'phone', icon: 'pocket', tone: 'ok', title: m.share_trust_phone(), sub: m.share_trust_phone_sub() },
          { key: 'who', icon: 'you', tone: 'ok', title: m.share_trust_who(), sub: m.share_account_private_sub() },
          { key: 'reports', icon: 'camera', tone: 'ok', title: m.share_trust_reports(), sub: m.share_trust_reports_sub() },
          { key: 'hatid', icon: 'share', tone: 'ok', title: m.share_trust_hatid(), sub: m.share_trust_hatid_sub() },
        ]} />
      </Section>
      <Topics>
      <Topic title={m.atlas_info_device()}>
        <p>{m.atlas_info_more_device()}</p>
        <p>{m.share_trust_more_map()}</p>
        <p>{m.trust_privacy_more_device()}</p>
      </Topic>
      <Topic title={m.atlas_info_send()}>
        <p>{m.trust_privacy_more_visits()}</p>
        <p>{m.trust_privacy_more_weather()}</p>
        <p>{m.atlas_info_more_signin()}</p>
        <p>{m.trust_privacy_more_cookie()}</p>
        <p>{m.atlas_info_more_reports()}</p>
        <p>{m.atlas_info_more_keep()}</p>
      </Topic>
      <Topic title={m.atlas_info_rights()}>
        <p>{m.atlas_info_more_rights()}</p>
        <p>{m.settings_signin_deleted_more_kept()}</p>
        <p>{m.trust_privacy_more_control()}</p>
      </Topic>
      <Topic title={m.atlas_info_notice()}>
        <p>{m.atlas_info_more_law()}</p>
        <p>{m.atlas_info_more_contact()}</p>
        <p>{m.trust_privacy_more_gap()}</p>
        <a href="https://privacy.gov.ph/data-subject-rights/">{m.trust_privacy_more_npc()}</a>
      </Topic>
      </Topics>
    </Info>
  );
}
