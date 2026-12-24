import { ART_SCENE_MARKERS, ArtScene, Badge, Surface } from '@merlin/ui';

/* A scene declares its bounds, one focal occluder, and its content parts. The
   demo keeps the parts outside the occluder by construction. */
export const artSceneShowcase = {
  id: 'art-scene',
  title: 'ArtScene',
  description:
    'One figure, one named scene canvas. Marked parts stay inside it and clear every marked occluder, in still and moving poses. Decoration stays unmarked; controls stay outside.',
  render: () => (
    <ArtScene label="A surface at the centre with two badges beside it." framed>
      <div className="ds-art-scene-demo">
        <Surface surface="well" className="ds-art-scene-core" {...{ [ART_SCENE_MARKERS.occluder]: 'core' }}>
          Core
        </Surface>
        <span {...{ [ART_SCENE_MARKERS.part]: 'one' }}><Badge variant="primary">One</Badge></span>
        <span {...{ [ART_SCENE_MARKERS.part]: 'two' }}><Badge variant="plate">Two</Badge></span>
      </div>
    </ArtScene>
  ),
};
