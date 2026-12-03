/* The reference pages read one resolved theme from the generated model, so the
   engine runs at generation time, not in every page. */
import { MODEL } from '../../docs/model';

export const REFERENCE_THEME = MODEL.theme;
