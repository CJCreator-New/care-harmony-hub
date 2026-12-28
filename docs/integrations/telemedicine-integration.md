# Video visits

Video visits are part of the app. No Zoom, Teams or other video service is used, and there is no account to set up.

How to make a call is in the [Doctor guide](../workflows/doctor.md) and, for the patient, in the [Patient guide](../workflows/patient.md).

## How it works

1. The visit is booked with the type **Telemedicine**. The page **Telemedicine** lists these visits for today and the coming days. A patient who has any other visit booked can be called from there too.
2. The doctor asks the patient to agree. The answer is kept in `patient_consents` and in the activity log.
3. The doctor calls. The patient must have **My appointments** open in the portal and presses **Answer**.
4. The two browsers find each other through Supabase Realtime. Sound and picture then go directly from one browser to the other (WebRTC, encrypted by the browser).
5. The doctor writes the note in the same visit page as for any other patient.

The code is in `src/components/telemedicine/` and `src/pages/telemedicine/TelemedicinePage.tsx`. `videoCall.ts` makes the connection, and `videoCallFlow.ts` holds the states of a call.

## What to know

- **Not every network lets two browsers talk directly.** The app uses public servers so that each side can find its own address, but no server that passes the call on. When it cannot connect, it says "The two sides could not be connected over this network." Try another network, or phone the patient.
- Both sides need a camera or a microphone, and must allow the browser to use it.
- The doctor can share the screen.
- A call is not recorded, and there is no chat in it.
- The app does not ring the patient's phone and sends no link. The portal page must be open.
- For an emergency, the patient calls 112 or 108.

## What does not exist

- Calls with more than two sides, and a waiting room.
- Recording and transcripts.
- A payment before the call.
- A test of the camera before the visit.

The table `telemedicine_sessions` and the edge function `telemedicine` are in the project, but the app uses neither.
