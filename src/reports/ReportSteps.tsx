import { m } from '../i18n';
import { Icon } from '../ui/Icon';

/** What happens to a report after it is sent. Beside the task that sends it. */
export function ReportSteps() {
  const steps = [
    { icon: 'map', title: m.share_report_step_map(), body: m.share_report_step_map_body() },
    { icon: 'eye', title: m.share_report_step_check(), body: m.share_report_step_check_body() },
    { icon: 'profile-standard', title: m.share_report_step_walks(), body: m.share_report_step_walks_body() },
  ];
  return (
    <section className="r2-section" aria-labelledby="rp-steps-title">
      <h2 id="rp-steps-title" className="r2-section-title">{m.share_report_steps_title()}</h2>
      <ol className="r2-card r2-rows rp-steps">
        {steps.map((s) => (
          <li key={s.icon} className="r2-row">
            <span className="lead" aria-hidden="true"><Icon name={s.icon} variant="tint" /></span>
            <span className="text"><b>{s.title}</b><span>{s.body}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}
