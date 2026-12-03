import { MODEL } from '../../docs/model';
import { DsBlock } from './DsBlock';

/* The limits live in the reference. The story points at them; it does not
   carry a second copy of the gaps. */
export function Operating() {
  return (
    <div className="ds-story">
      <DsBlock id="limits" title="Known gaps">
        <p className="ds-note">
          {MODEL.system.limits.length} gaps remain. They stay here so a reader
          does not look for a control that does not exist.
        </p>
        <div className="ds-limits">
          {MODEL.system.limits.map((limit) => (
            <p className="ds-limit" key={limit.lead}>
              <strong>{limit.lead}</strong>
              {limit.body}
            </p>
          ))}
        </div>
      </DsBlock>

      <DsBlock id="workflow" title="Build and verify">
        <p className="ds-note">
          <code className="ds-inline-code">npm run generate</code> rewrites every
          artifact. <code className="ds-inline-code">npm run build</code> regenerates,
          prerenders, typechecks, and runs the engine and render tests. Run{' '}
          <code className="ds-inline-code">npm run test:pages</code> after the
          build; the suite serves the built client.
        </p>
        <p className="ds-note">
          The page tests count the catalog, every tier, and the reference tables.
          Add a showcase and one catalog row; the counts follow. Each gate checks
          an artifact: the generated sheet, the parsed manifest, the rendered
          page, or a resolved claim.
        </p>
      </DsBlock>
    </div>
  );
}
