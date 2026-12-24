import { Surface } from '@merlin/surface';
import { SiteLayout } from '../../components/SiteLayout';
import { home } from './home.surface';
import { homeComponents } from './components';

/* The page is the shell. The surface owns the composition. */
export default function HomePage() {
  return (
    <SiteLayout current="home">
      <Surface definition={home} components={homeComponents} />
    </SiteLayout>
  );
}
