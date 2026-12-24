import { Cluster, Slider } from '@merlin/ui';

export const sliderShowcase = {
  id: 'slider',
  title: 'Slider',
  description: 'A labelled native range that fits any wrap panel and adapts its columns to the container width.',
  render: () => (
    <div className="ds-stack">
      <Cluster gap="normal">
        <Slider id="showcase-single" label="Throughput" value={420} display="420 req/s" min={0} max={1000} step={10} onChange={() => {}} />
      </Cluster>
      <Cluster gap="normal">
        <Slider id="showcase-pair-a" label="Primary hue" value={257} display="257°" min={0} max={360} step={1} swatch="primary" onChange={() => {}} />
        <Slider id="showcase-pair-b" label="Accent hue" value={48} display="48°" min={0} max={360} step={1} swatch="accent" onChange={() => {}} />
      </Cluster>
      <Cluster gap="normal">
        {['Compute', 'Memory', 'Storage', 'Network'].map((label, index) => (
          <Slider key={label} id={`showcase-grid-${index}`} label={label} value={50 + index * 10} display={`${50 + index * 10}%`} min={0} max={100} step={1} onChange={() => {}} />
        ))}
      </Cluster>
    </div>
  ),
};
