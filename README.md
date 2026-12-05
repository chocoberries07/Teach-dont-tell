# Teach, Don't Tell — AI Binary Search Learning Companion

An AI-powered Socratic tutor built for the **PromptWars: The AI Learning Companion** challenge. Rather than giving away answers, the tutor diagnoses learner misconceptions against the official Binary Search Concept Card and guides them through at most 3 turns, 2 progressive hints, and 1 neutral clarifying question.

## Technology Stack

- **Frontend:** Vanilla HTML5, CSS3, and ES Modules (`public/`)
- **Backend / Serverless Proxy:** Node.js (`server.js` for local dev, `api/tutor.js` for Vercel Serverless Functions)
- **Generative AI:** Google Gemini API (`gemini-3.5-flash-lite` via REST `generateContent` with structured JSON output)
- **Testing:** Built-in Node.js test runner (`node --test`) with zero external dependencies

## Local Setup

1. Clone this repository and navigate into it:
   ```bash
   git clone https://github.com/chocoberries07/Teach-dont-tell.git
   cd Teach-dont-tell
   ```
2. Create a `.env` file from the template and add your free Gemini API key (from Google AI Studio):
   ```bash
   cp .env.example .env
   ```
   Edit `.env`:
   ```env
   GEMINI_API_KEY=your_actual_gemini_api_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   PORT=3000
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Open [http://localhost:3000](http://localhost:3000) in your browser.
5. Run the automated test suite:
   ```bash
   npm test
   ```

## AI Integration & Security

- **Server-Side Key Isolation:** `GEMINI_API_KEY` is read exclusively inside server-side code (`lib/geminiClient.js`) via environment variables and passed via the `x-goog-api-key` header. It is never bundled into or exposed to browser code.
- **Structured AI Output:** Requests enforce `responseMimeType: "application/json"` with a strict `responseSchema` returning `classification`, `detected_gap`, `action_taken`, `tutor_message`, `summary_explanation`, and `next_step_recommendation`.
- **Concept Grounding:** `lib/conceptCard.js` embeds the exact Binary Search Concept Card, `[3, 8, 12, 17, 23, 31, 38, 42, 56]` practice problem (target `31`), and reference trace (`mid` sequence `4 -> 6 -> 5`, index `5`, `3` elements inspected).
- **Resilient Fallback:** If the Gemini API is unreachable or rate-limited, `runRuleBasedFallback` engages automatically and marks responses with `[Fallback Mode: AI provider unavailable — using rule-based evaluation]`.

## Prompt Architecture & Injection Resistance

- **Untrusted Input Delimiters:** Learner messages are wrapped in `<UNTRUSTED_LEARNER_MESSAGE>...</UNTRUSTED_LEARNER_MESSAGE>` and the system instruction explicitly directs the model to treat learner text strictly as data to evaluate.
- **Deterministic Pre-Checks:** `lib/stateMachine.js` detects prompt-injection attempts (rule overrides, prompt extraction, role switching), empty messages, and explicit `"Show me the answer"` requests before calling the LLM so injection phrases can never trigger a valid solution reveal.

## Application-Enforced Interaction Flow

The state machine in `lib/stateMachine.js` and `lib/tutorEngine.js` enforces all challenge rules deterministically in application state:
- **Max 3 Learner Turns:** Every submitted message (including empty, off-topic, prompt injection, and Show Solution) consumes 1 turn.
- **Max 1 Neutral Clarification:** Permitted only on Turn 1 when essential information is missing, without leaking any clue.
- **Max 2 Progressive Hints:** Partial answers are treated as incorrect for flow purposes and receive targeted hints. If a clarification was used in Turn 1, only Hint 1 may be given during the run.
- **Turn 3 / Show Solution Termination:** Failing Turn 3 or triggering Show Solution reveals the worked reference solution and assigns `Getting Started`.
- **Understanding Summary:** Assigns `Demonstrated Understanding` (correct before any hint, even after a neutral clarification), `Developing` (correct after 1–2 hints), or `Getting Started` (worked solution required), paired with an evidence-based explanation and one personalised next-step recommendation.
- **Start New Run:** Resets turn count, hint count, clarification flag, chat context, and summary state cleanly.

## Known Limitations

- Run state is held client-side and validated/clamped per turn on the serverless backend for stateless deployment compatibility on Vercel without requiring a database.
- The optional stretch code-execution sandbox is intentionally omitted to focus on the core Socratic written-reasoning experience.
