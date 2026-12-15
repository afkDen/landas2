import { useState } from 'react';
import { useParams } from 'react-router';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Civic, Path } from './Civic';

const answers = ['yes', 'no', 'unsure'] as const;
const storageKey = 'landas:street-check:v1';
type Answers = Record<string, (typeof answers)[number]>;
function restore(): Answers {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    if (
      saved &&
      typeof saved === 'object' &&
      !Array.isArray(saved) &&
      Object.values(saved).every((value) => answers.includes(value))
    )
      return saved as Answers;
  } catch {
    /* Storage may be disabled. */
  }
  return {};
}

export function Component() {
  const { taskId } = useParams();
  const [values, setValues] = useState(restore);
  const [failed, setFailed] = useState(false);
  const questions = [
    ['ramp', m.atlas_civic_surface()],
    ['profile-wheelchair', m.atlas_civic_width()],
    ['curb-ramp', m.atlas_civic_curb()],
    ['crossing', m.atlas_civic_cross()],
    ['tactile-paving', m.atlas_civic_tactile()],
  ] as const;
  const labels = { yes: m.atlas_civic_yes(), no: m.atlas_civic_no(), unsure: m.atlas_civic_unsure() };
  const done = questions.filter(([key]) => values[key]).length;
  function save(next: Answers) {
    setValues(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <Civic
      title={m.atlas_civic_solo()}
      intro={taskId === 'local' ? m.atlas_civic_check_intro() : m.atlas_civic_unassigned()}
      note={
        <>
          <Icon name="save" />
          <p role="status">{failed ? m.atlas_civic_save_error() : m.atlas_civic_local()}</p>
        </>
      }
    >
      <div className="civic-progress">
        <h2 aria-live="polite">
          {done === questions.length
            ? m.atlas_civic_complete()
            : m.atlas_civic_progress({ count: done, total: questions.length })}
        </h2>
        <progress aria-label={m.atlas_civic_solo()} max={questions.length} value={done} />
      </div>
      {questions.map(([key, text]) => (
        <fieldset key={key}>
          <legend>
            <Icon name={key} />
            {text}
          </legend>
          <div className="civic-options">
            {answers.map((answer) => (
              <label key={answer}>
                <input
                  type="radio"
                  name={key}
                  value={answer}
                  checked={values[key] === answer}
                  onChange={() => save({ ...values, [key]: answer })}
                />
                {labels[answer]}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <Path to="/report/new" icon="report">
        {m.offline_pin_title()}
      </Path>
      {done > 0 && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            if (window.confirm(m.atlas_civic_confirm())) save({});
          }}
        >
          {m.atlas_civic_clear()}
        </button>
      )}
      <Path to="/community" icon="back">
        {m.map_checked_more_help_link()}
      </Path>
    </Civic>
  );
}
