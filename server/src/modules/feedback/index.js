import { bus, EVENTS } from '../../shared/events/bus.js';
import { startObservation, resolveObservation, dropObservation } from './feedback.service.js';

// once at boot: score every proactive hint, resolve early if the interview ends inside the window
export function startFeedback() {
    bus.on(EVENTS.INTERVENTION_DELIVERED, startObservation);
    bus.on(EVENTS.SESSION_ENDED, ({ sessionId, status, state }) => (status === 'interrupted' ? dropObservation(sessionId) : resolveObservation(sessionId, state)));
}
