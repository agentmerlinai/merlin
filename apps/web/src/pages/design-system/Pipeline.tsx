import { MODEL } from '../../docs/model';

const FLOW = MODEL.system.flow;

/* The story shows the path in four steps. The detail lives in Foundations. */
export function Pipeline() {
  return (
    <ol className="ds-flow" aria-label="Token path">
      {FLOW.map((step, index) => (
        <li className="ds-flow-step" key={step.title}>
          <span className="ds-flow-n" aria-hidden="true">
            {String(index + 1).padStart(2, '0')}
          </span>
          <h3>{step.title}</h3>
          <p>{step.body}</p>
        </li>
      ))}
    </ol>
  );
}
