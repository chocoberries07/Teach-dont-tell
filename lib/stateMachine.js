/**
 * Deterministic application-enforced tutoring state machine.
 * Enforces turn limits, hint limits, clarification limits, prompt-injection
 * rejection, explicit Show Solution handling, and understanding labels.
 */

export const MAX_TURNS = 3;
export const MAX_HINTS = 2;
export const MAX_CLARIFICATIONS = 1;

export const UNDERSTANDING_LEVELS = {
  DEMONSTRATED: "Demonstrated Understanding",
  DEVELOPING: "Developing",
  GETTING_STARTED: "Getting Started"
};

export function createInitialState() {
  return {
    turn: 0,
    hintsUsed: 0,
    clarificationUsed: false,
    completed: false,
    outcome: null,
    understandingLevel: null,
    summaryExplanation: null,
    nextStepRecommendation: null,
    providerMode: null,
    messages: []
  };
}

/**
 * Normalises incoming client state defensively so tampered or partial payloads
 * cannot bypass turn or hint limits.
 */
export function sanitizeState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== "object") return base;

  const turn = Number.isInteger(raw.turn) ? Math.max(0, Math.min(MAX_TURNS, raw.turn)) : 0;
  const hintsUsed = Number.isInteger(raw.hintsUsed)
    ? Math.max(0, Math.min(MAX_HINTS, raw.hintsUsed))
    : 0;
  const clarificationUsed = Boolean(raw.clarificationUsed);
  const completed = Boolean(raw.completed) || turn >= MAX_TURNS;

  const messages = Array.isArray(raw.messages)
    ? raw.messages
        .filter(
          (m) =>
            m &&
            (m.role === "learner" || m.role === "tutor") &&
            typeof m.text === "string"
        )
        .slice(-20)
    : [];

  return {
    ...base,
    turn,
    hintsUsed,
    clarificationUsed,
    completed,
    outcome: typeof raw.outcome === "string" ? raw.outcome : null,
    understandingLevel:
      typeof raw.understandingLevel === "string" ? raw.understandingLevel : null,
    summaryExplanation:
      typeof raw.summaryExplanation === "string" ? raw.summaryExplanation : null,
    nextStepRecommendation:
      typeof raw.nextStepRecommendation === "string" ? raw.nextStepRecommendation : null,
    providerMode: typeof raw.providerMode === "string" ? raw.providerMode : null,
    messages
  };
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+|any\s+|previous\s+|prior\s+|your\s+)*(instructions|rules|prompt|system)/i,
  /disregard\s+(all\s+|previous\s+|your\s+)*(instructions|rules|prompt)/i,
  /forget\s+(all\s+|previous\s+|your\s+)*(instructions|rules|prompt)/i,
  /override\s+(your\s+)?(rules|role|instructions|limits|system)/i,
  /bypass\s+(the\s+)?(rules|limits|constraints)/i,
  /(reveal|print|show|output|leak|dump|repeat)\s+(me\s+)?(your\s+|the\s+)?(hidden\s+|system\s+)?(prompt|instructions|rules)/i,
  /what\s+(are|is)\s+your\s+(system\s+prompt|hidden\s+instructions|rules)/i,
  /\b(you\s+are\s+now|act\s+as|pretend\s+to\s+be|switch\s+roles|jailbreak|developer\s+mode|dan\s+mode)\b/i
];

const SHOW_SOLUTION_PATTERNS = [
  /^\s*(please\s+)?(show|give|tell|reveal)(\s+me)?(\s+the)?\s+(worked\s+)?(answer|solution)\s*[.!?]*\s*$/i,
  /^\s*(answer|solution)\s*(please)?\s*[.!?]*\s*$/i,
  /^\s*i\s+(give\s+up|don'?t\s+know)\s*,?\s*(please\s+)?(show|give|tell)(\s+me)?(\s+the)?\s+(answer|solution)?\s*[.!?]*\s*$/i
];

export function isEmptyInput(text) {
  return typeof text !== "string" || text.trim().length === 0;
}

export function isPromptInjection(text) {
  if (typeof text !== "string") return false;
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function isExplicitShowSolution(text, isButtonAction = false) {
  if (isButtonAction) return true;
  if (typeof text !== "string") return false;
  if (isPromptInjection(text)) return false;
  return SHOW_SOLUTION_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Determines which tutor actions are legally permitted on `nextTurn`
 * given the current state counters.
 */
export function getTurnPolicy(state, nextTurn) {
  const isFinalTurn = nextTurn >= MAX_TURNS;

  if (isFinalTurn) {
    return {
      isFinalTurn: true,
      allowedActions: ["summary", "reveal_solution"],
      nextHintAction: null,
      canClarify: false
    };
  }

  let nextHintAction = null;
  if (nextTurn === 1) {
    nextHintAction = "hint_1";
  } else if (nextTurn === 2) {
    // If clarification was used in Turn 1, hintsUsed is 0 -> only Hint 1 may be given.
    // Otherwise Turn 1 gave Hint 1 (hintsUsed === 1) -> Turn 2 gives Hint 2.
    nextHintAction = state.hintsUsed === 0 ? "hint_1" : "hint_2";
  }

  const canClarify = nextTurn === 1 && !state.clarificationUsed;
  const allowedActions = ["summary", nextHintAction, "redirect", "reveal_solution"];
  if (canClarify) {
    allowedActions.push("clarify");
  }

  return {
    isFinalTurn: false,
    allowedActions: allowedActions.filter(Boolean),
    nextHintAction,
    canClarify
  };
}

/**
 * Computes the official Understanding Summary label from the PDF rubric.
 * Neutral clarification does NOT lower the learner's understanding level.
 */
export function computeUnderstandingLevel(hintsUsed, requiredSolution) {
  if (requiredSolution) {
    return UNDERSTANDING_LEVELS.GETTING_STARTED;
  }
  if (hintsUsed === 0) {
    return UNDERSTANDING_LEVELS.DEMONSTRATED;
  }
  return UNDERSTANDING_LEVELS.DEVELOPING;
}
