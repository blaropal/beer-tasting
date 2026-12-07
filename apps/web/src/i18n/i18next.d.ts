import 'i18next';
import type is from './is.json';

// Type-checked translation keys; is.json is the source of truth.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof is };
  }
}
