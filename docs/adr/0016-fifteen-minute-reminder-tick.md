# ADR-0016: A 15-minute tick, and reminders computed when it runs

- Status: Accepted
- Date: 2026-11-04
- Amends: ADR-0007

## Context

ADR-0007 checks reminders every minute. The academy has about 25 groups, and a minute tick is more runs than that volume needs. Session reminders (US-26) also have to follow a reschedule, a cancellation and an instructor change.

## Decision

The push tick and the session-reminder job each use `@Cron('0,15,30,45 * * * *')`. Quarter hours are the same in Cairo and UTC, so the cron has no timezone. A few seconds after startup each job runs once, without awaiting, so overdue work does not wait for the next quarter hour. Tests turn that run off, because every e2e file boots the API against one database.

A failed push waits 15, 30, 60, then 120 minutes before the next try. Five attempts is unchanged.

Session reminders are not stored as future jobs. Each run reads Scheduled sessions and sends a lead (1 day, then 1 hour) whose moment has passed and whose start is still ahead, inside a short grace window. The instructor on the session at that read is the only recipient. The claim is a row in `session_reminders`, inserted before `notify` with `ON CONFLICT DO NOTHING`, in the same transaction. The unique key is `(session_id, lead_minutes)`, not the clock time.

## Alternatives considered

- Keep the one-minute interval: more runs than 25 groups need.
- Store a job per session when it is generated, and rewrite it on every reschedule, cancel and instructor change: a missed rewrite sends the old time.

## Consequences

- A push, for example "payment recorded", can arrive up to 15 minutes after the event.
- The 1-hour reminder can arrive 45 to 60 minutes before the session, so its text names the clock time.
- A session that already received its 1-day reminder, then was rescheduled, does not receive that reminder again. That is intended.
- A session that already received its 1-hour reminder, then was moved further away, does not receive that reminder again before the new time. That is rare and intended: the key is the session and the lead, not the time.
- The 1-hour lead still fires at a new time when it has not been sent yet.

## Note, 2026-11-06: the "not marked yet" report (SCRUM-43)

The same tick sends one more thing. A session still Scheduled two hours after it ended (`scheduled_at` plus `duration_min`) is reported to every active user who holds `sessions.read:any`, once per session (`session_reports`, unique on the session and the kind). A session that ended more than 24 hours before the run is ignored, so a deploy never reports old sessions. It is the only session report that needs a clock: a session nobody marks writes nothing, so nothing can trigger it. The held and cancelled reports are not time-based: the Held and the Cancel send them in their own transaction.

**Removed, 2027-01-02 (SCRUM-88).** The admin no longer wants this report, so the tick no longer sends it and `SessionReportJob` is gone. The `unmarked` value of `session_report_kind` stays for the rows sent before, and nothing writes it. The held and cancelled reports are unchanged.

## Note, 2026-11-10: the leads and thresholds are reminder rules (SCRUM-47)

The session leads (1 day, 1 hour) and the payment thresholds (2 and 1 sessions left) are no longer constants: they are the academy's active `reminder_rules`, read by each run, and a new academy starts with the same values. The moment of a session reminder does not change: it is sent inside a window after its lead, now `grace = lead / 2` minutes, at least 15 (one tick) and at most 180, which is 30 for the 1-hour lead and 180 for the 1-day lead as before. Every active lead is checked on its own, so two leads with overlapping windows both send. A change of a rule only affects reminders not sent yet, because the reminders are computed when they are due and each one sent is claimed by its value. The lead of a rule is at least 30 minutes, since the tick runs every 15.
