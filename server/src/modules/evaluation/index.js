import { bus, EVENTS } from '../../shared/events/bus.js';
import { generateSummary } from './evaluation.service.js';

export { generateSummary };

// once at boot: every ended interview gets its evaluation, whatever the reason it ended
export function startEvaluation() {
    bus.on(EVENTS.SESSION_ENDED, generateSummary);
}
