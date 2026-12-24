import { createContext, useContext } from 'react';
import { chartPatternId } from './chart-series.ts';

export const ChartContext = createContext<string | undefined>(undefined);

export function useChartPattern(series: number): string {
  const prefix = useContext(ChartContext);
  if (!prefix) throw new Error('chart: useChartPattern must sit inside <Chart>');
  return `url(#${chartPatternId(prefix, series)})`;
}
