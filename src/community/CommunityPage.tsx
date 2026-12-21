import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getMe } from '../account/api';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Col, Notice, Page, PageGrid, Rows, Section } from '../ui/Page';
import { HowRows, MapathonRows, MapathonsMap, useMapathons } from './Mapathons';
import { useWaitingChecks } from './useChecks';
import './community.css';

/**
 * "Help check streets" (SPEC AC18): the mapathons running now, where they are and how far along. Organisers and
 * moderators get one extra action each; everything else is the same for everyone.
 */
export function Component() {
  const { load, retry } = useMapathons();
  const [roles, setRoles] = useState<string[]>([]);
  const { waiting, last } = useWaitingChecks();

  useEffect(() => {
    getMe().then(
      (me) => setRoles(me?.roles.map((r) => r.role) ?? []),
      () => setRoles([]),
    );
  }, []);

  const organiser = roles.includes('organiser') || roles.includes('admin');
  const moderator = roles.includes('moderator') || roles.includes('admin');
  const some = load.s === 'ready' && load.list.length > 0;

  return (
    <Page
      title={m.community_title()}
      lead={m.community_intro()}
      back={{ to: '/help', label: m.shell_help_title() }}
      actions={organiser && (
        <Link className="r2-btn r2-btn-primary" to="/community/new">
          <Icon name="layers" />
          {m.community_start_link()}
        </Link>
      )}
    >
      <p role="status" className={last?.sent ? 'cm-sent' : 'sr'}>
        {last?.sent ? m.community_sent_toast({ count: last.sent }) : ''}
      </p>
      {waiting > 0 && <Notice icon="save" title={m.community_waiting({ count: waiting })} />}
      <PageGrid>
        <Col>
          <Section title={m.community_list_title()} id="cm-list-title">
            <MapathonRows load={load} retry={retry} />
          </Section>
          <Rows rows={[
            ...(moderator ? [{ key: 'settle', icon: 'state-unknown', title: m.community_review_link(), to: '/community/review' }] : []),
            { key: 'mine', icon: 'report-open', tone: 'jade' as const, title: m.route_my_reports(), sub: m.shell_sub_my_reports(), to: '/me/reports' },
            { key: 'how', icon: 'checked-partly', title: m.map_checked_more_about_link(), sub: m.shell_sub_coverage(), to: '/about/coverage' },
          ]} />
        </Col>
        <Col>
          {some && <div className="cm-where"><MapathonsMap list={load.list} /></div>}
          <Section title={m.civic_how_title()} id="cm-how">
            <HowRows />
          </Section>
        </Col>
      </PageGrid>
    </Page>
  );
}
