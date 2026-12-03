import { Table } from '@merlin/ui';
import { MODEL } from '../../docs/model';
import { siteHref } from '../../data/site';
import { DsBlock } from './DsBlock';

const EXTENSIONS = MODEL.system.seams;

const ROWS = EXTENSIONS.map((row) => [
  row.need,
  <code className="ds-inline-code">{row.seam}</code>,
  <code className="ds-inline-code">{row.where}</code>,
  row.guard,
]);

export function SeamsTable() {
  return (
    <DsBlock id="extension-points" title="Extension points">
      <p className="ds-note">
        Each row is a supported seam. Use the first row that fits the need.
        Larger seams carry more validation.
      </p>
      <Table
        label="Extension points"
        size="sm"
        columns={['Need', 'Seam', 'Where', 'Guard']}
        rows={ROWS}
      />
      <p className="ds-note">
        {MODEL.system.limits.length} gaps remain. <a href={`${siteHref('/design-system/reference/operating/')}#limits`}>Read the known gaps</a>.
      </p>
    </DsBlock>
  );
}
