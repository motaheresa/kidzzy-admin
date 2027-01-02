/**
 * How long before a session's scheduled start its recording may begin and still be that
 * session's (SCRUM-90, ADR-0019). An instructor often opens the Meet, and its recording, a few
 * minutes early, so the recording time can be earlier than the scheduled time. Without this grace
 * such a recording would match last week's session of the same (reused) Meet code instead.
 */
export const EARLY_RECORDING_GRACE_MINUTES = 30;

export const EARLY_RECORDING_GRACE_MS = EARLY_RECORDING_GRACE_MINUTES * 60_000;
