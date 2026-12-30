import { Math } from '@merlin/ui';

/* Showcase markup is a literal MathML string: the showcase has no compiled
   artifact of its own, and MathML is the presentation surface either way. */
const ENERGY = `<math display="block" xmlns="http://www.w3.org/1998/Math/MathML"><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow></math>`;

const EXPECTED_GAP = `<math display="block" xmlns="http://www.w3.org/1998/Math/MathML"><mrow><mi>E</mi><mo>[</mo><mi>G</mi><mo>]</mo><mo>=</mo><msubsup><mo>∫</mo><mn>0</mn><mi>∞</mi></msubsup><mi>P</mi><mo>(</mo><mi>G</mi><mo>&gt;</mo><mi>t</mi><mo>)</mo><mi>d</mi><mi>t</mi></mrow></math>`;

export const mathShowcase = {
  id: 'math',
  title: 'Math',
  description: 'A typeset equation. The surface compiler renders TeX at generate time; screen readers get the MathML inside.',
  render: () => (
    <div className="ds-stack">
      <Math markup={ENERGY} label="Energy" />
      <Math markup={EXPECTED_GAP} label="Expected idle gap" />
    </div>
  ),
};
