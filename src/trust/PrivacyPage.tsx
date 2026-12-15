import { m } from '../i18n';
import { Info, Topic } from './Info';

export function Component() {
  return (
    <Info
      title={m.route_privacy()}
      intro={m.atlas_info_local()}
      tip={m.mode_rain_more_privacy()}
      to="/account"
      link={m.route_account()}
    >
      <Topic title={m.atlas_info_device()}>
        <p>{m.atlas_info_more_device()}</p>
      </Topic>
      <Topic title={m.atlas_info_send()}>
        <p>{m.atlas_info_more_signin()}</p>
        <p>{m.atlas_info_more_reports()}</p>
        <p>{m.atlas_info_more_keep()}</p>
      </Topic>
      <Topic title={m.atlas_info_rights()}>
        <p>{m.atlas_info_more_rights()}</p>
        <p>{m.settings_signin_deleted_more_kept()}</p>
      </Topic>
      <Topic title={m.atlas_info_notice()}>
        <p>{m.atlas_info_more_law()}</p>
        <p>{m.atlas_info_more_contact()}</p>
      </Topic>
    </Info>
  );
}
