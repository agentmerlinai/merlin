import type { PageRoute } from '../../docs/route';
import { ComponentPage } from './ComponentPage';

export default function Page({ route }: { route: PageRoute }) {
  return <ComponentPage route={route} />;
}
