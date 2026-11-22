import { bus, EVENTS } from '../../shared/events/bus.js';
import { generateSummary } from './evaluation.service.js';

export { generateSummary };

// once at boot: every ended interview gets its evaluation, except one cut short by a server shutdown:
// grading that would mark the candidate down for our restart
export function startEvaluation() {
    bus.on(EVENTS.SESSION_ENDED, (event) => (event.status === 'interrupted' ? null : generateSummary(event)));
}
