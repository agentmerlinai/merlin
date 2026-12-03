import { ThemeControls } from './ThemeControls';

/* The design-system page keeps the full control set. The home kit section
   reads the same store, so the two surfaces cannot drift. */
export function ThemeLab() {
  return <ThemeControls />;
}
