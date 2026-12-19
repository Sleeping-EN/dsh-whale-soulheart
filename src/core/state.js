/** Re-export the host-independent protocol validator for plugin callers. */
export {
  STATE_SCHEMA_VERSION,
  validateStateObject,
  normalizeState,
  parseStateText,
} from '../../protocol/validate-rhythm.mjs';
