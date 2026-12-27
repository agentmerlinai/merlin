import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeFreezeAndResume } from './runtime-freeze-and-resume.surface';

export default function RuntimeFreezeAndResumePage() {
  return <SurfaceDocsPage current="runtime-freeze-and-resume" definition={runtimeFreezeAndResume} toc="surface" />;
}
