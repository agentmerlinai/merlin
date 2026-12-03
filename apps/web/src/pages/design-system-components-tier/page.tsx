import type { PageRoute } from '../../docs/route';
import { TierPage } from '../design-system-components/TierPage';

export default function Page({ route }: { route: PageRoute }) {
  return <TierPage route={route} />;
}
