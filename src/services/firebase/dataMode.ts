/**
 * ESAIA - Data mode
 *
 * Demo seeds and synthetic series exist only for local previews with no backend.
 * Once a real Firebase project is configured, every service returns real
 * documents (including "none"), never fabricated ones.
 */
import { isFirebaseConfigured } from './config';

export const allowDemoData = !isFirebaseConfigured;
