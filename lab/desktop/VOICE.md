# Live questions in the treatment room

**Explain → Listen** plays the bundled recordings offline. No account or microphone is needed.

**Ask a question by voice** is a separate, optional online service. OpenAI bills the
API account for audio, transcription and text. A ChatGPT subscription does not cover it.
The tutor uses a synthetic voice and can make mistakes. Use it only to explore this
teaching model. Keep personal, clinical and confidential information out of questions.

## Use the tutor

1. Before opening Studio, make a dedicated API key available to the host process
   in `BEAMLINE_OPENAI_API_KEY`. The general `OPENAI_API_KEY` is ignored.
   Use a secret manager or a protected launch environment. Keep the key out of source
   files, shell history, lessons and progress files. Studio has no key entry or storage.
2. Open **Treatment room → Explain → Ask a question by voice**.
   This checks local availability. It does not open the microphone or make a connection.
3. Expand **What gets sent?** to inspect the destination, session configuration and
   audio events. Choose **Enable voice for this session** and read the consent dialog.
   **Keep offline** is the default.
4. Hold **Hold to talk** with the pointer, or focus it and hold Space or Enter.
   Wait for the listening message before speaking. Release to send your question.
   A new connection opens for each question. The tutor receives no earlier questions.
5. **Stop voice** cancels capture or an answer, including queued speech. Close the
   voice panel to end consent and clear the transcript. Reopen it to refresh the
   original room settings. The preview sliders never change that snapshot.

Approval lasts up to five minutes. Hiding the panel, leaving the explanation or
switching away from an active session revokes it. Time and size limits do not cap
the bill. Check [current API prices](https://openai.com/api/pricing/) and the
[provider's data controls](https://developers.openai.com/api/docs/guides/your-data).

## Data sent with each question

The host accepts only gantry, collimator and couch angles in degrees, field widths
at the isocentre in centimetres, and the field shape (`jaws` or `target`). It checks
the ranges and rounds numeric values to two decimal places. Audio is mono 24 kHz
PCM16. The fixed tutor instructions and these room settings go to
`wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1`.

The only action an answer may request is to display **Beam**, **Leaves** or **Field**.
A successful request sends a single acknowledgement. It cannot move the machine,
modify the room, open files or load another URL. Studio sends no screenshots,
progress, leaf positions, image data, histories or previous transcripts.

The microphone is restricted to the trusted main frame during an approved recording.
The host supplies the authorization header, verifies TLS and rejects redirects.
Studio keeps no local recordings, transcripts or provider error logs. OpenAI's
own retention rules apply to the data it receives.

## Limits and verification

- A connection has ten seconds to open. An input lasts at most 20 seconds
  (960,000 bytes, up to 24,000 per chunk). The response deadline is 40 seconds
  after submission. Incoming audio is capped at 2,880,000 bytes.
- The host waits up to three seconds within that deadline for late input captions.
  The microphone has already been released. Invalid messages, unexpected actions
  and overflows stop the turn. Audio and captions from old turns are ignored.
- Developers can run `node lab/desktop/test/tutor.mjs` from the source tree.
  The test uses isolated profiles, simulated consent, microphone samples, playback
  and server events. `--unit` runs just the host checks. Evidence is saved under
  `lab/local/desktop/voice-test`. These tests do not establish live provider access,
  real-device audio quality, latency or account billing.
- After building, `node lab/desktop/test/voice-device.mjs` checks microphone permissions,
  audio capture and response playback using a silent Chromium test input and a local
  WebSocket server. It also checks that the transcript and buttons fit a 920 × 660 window.

## Technical references

- [Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations)
- [Realtime WebSockets](https://developers.openai.com/api/docs/guides/realtime-websocket)
- [Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription)
- [Electron permissions](https://www.electronjs.org/docs/latest/api/session)
- [WebSocket client options](https://github.com/websockets/ws/blob/master/doc/ws.md)
