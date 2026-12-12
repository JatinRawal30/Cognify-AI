// detection tuning (LLD 3). Kept out of env vars because the RL feedback loop will adjust these.
export default {
    detection: {
        snapshotIntervalMs: 30_000,
        gracePeriodMs: 90_000,   // no escalation while they're still reading the question
        cooldownMs: 60_000,      // minimum gap between two escalations
        windowMs: 3 * 60_000,    // signals only look at the last 3 min, so S can fall again when they recover
        warmZoneMargin: 15,      // S >= T - 15 is worth asking the SLM about

        thresholds: { easy: 70, medium: 55, hard: 40 },

        // must add up to 1, so S stays on a 0-100 scale
        weights: {
            idle: 0.15,
            churn: 0.25,
            failures: 0.20,
            delayOutliers: 0.10,
            undos: 0.10,
            keystrokeDrop: 0.10,
            oscillation: 0.10,
        },

        // the raw value of each signal that counts as 100 (LLD 3.1). Anything above is capped.
        saturation: {
            idlePercent: 50,
            churnRatio: 3,
            failureStreak: 5,
            delayOutlierFreq: 0.5,
            undos: 10,
            oscillatingLines: 5,
        },
        oscillationMinEdits: 4,  // "edited more than 3 times" in the window

        helpLevelBounds: [25, 50, 75], // S below 25 → 0, below 50 → 1, below 75 → 2, else 3
    },
    interviewer: {
        observationMs: 3 * 60_000, // after a proactive hint detection holds off this long, so the hint gets a chance to work
    },
    // a paste of text that was not copied on the interview page
    paste: {
        minChars: 25,                // smaller pastes (a name, a number) are counted but not asked about; whitespace not counted
        cooldownMs: 2 * 60_000,      // the interviewer asks about a paste at most this often per problem
        tabReturnWindowMs: 30_000,   // a paste this soon after coming back to the tab is linked to that absence
    },
};
