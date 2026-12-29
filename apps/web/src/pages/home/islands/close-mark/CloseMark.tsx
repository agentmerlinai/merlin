import { ArtScene } from '@merlin/ui';
import { BrandMark } from '../../../../components/BrandMark';

/* The closing brand bookend: the hero orbit returns as a still ring around the
   mark, and the mark keeps the hero hat's rock gesture at bookend scale (see
   .close-mark in styles.css). The site footer owns the one authorship line. */
export function CloseMark() {
  return (
    <div className="close-mark">
      <div className="orbit-frame">
        <ArtScene label="Merlin mark framed by two orbit rings" framed={false}>
          <div className="orbit">
            <span className="orbit__core-glow" aria-hidden="true" />
            <span className="orbit__ring orbit__ring--outer" aria-hidden="true" />
            <span className="orbit__ring orbit__ring--inner" aria-hidden="true" />
            <div className="orbit__core" aria-hidden="true">
              <BrandMark className="orbit__mark" />
            </div>
          </div>
        </ArtScene>
      </div>
    </div>
  );
}
