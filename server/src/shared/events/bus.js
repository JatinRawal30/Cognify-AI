// in-process event bus, so modules can react to each other without importing each other
import { EventEmitter } from 'events';

export const EVENTS = {
    INTERVENTION_NEEDED: 'intervention.needed', // detection → interviewer: { sessionId, helpLevel, stuckIndex, reasoning, fallbackUsed }
    CODE_RAN: 'code.ran', // execution → interviewer, after a Run: { sessionId, run, prevRun, prevFailureStreak }
};

// captureRejections: a rejected async listener lands on 'error' below instead of crashing the process
export const bus = new EventEmitter({ captureRejections: true });

bus.on('error', (err) => console.error('event bus listener failed:', err));
