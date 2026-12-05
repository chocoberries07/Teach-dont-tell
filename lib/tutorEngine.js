/**
 * Main tutoring orchestrator.
 * Combines deterministic state-machine enforcement with Gemini structured responses
 * (and clearly labelled fallback on provider errors).
 */

import { WORKED_SOLUTION_TEXT } from "./conceptCard.js";
import {
  MAX_TURNS,
  computeUnderstandingLevel,
  getTurnPolicy,
  isEmptyInput,
  isExplicitShowSolution,
  isPromptInjection,
  sanitizeState
} from "./stateMachine.js";
import { callGeminiTutor, runRuleBasedFallback } from "./geminiClient.js";

function appendSummaryFooter(state, explanation, recommendation, providerMode) {
  return {
    ...state,
    completed: true,
    understandingLevel: computeUnderstandingLevel(
      state.hintsUsed,
      state.outcome === "revealed"
    ),
    summaryExplanation: explanation,
    nextStepRecommendation: recommendation,
    providerMode
  };
}

/**
 * Processes one learner submission (or Show Solution button click) and returns
 * the updated state plus a structured turn result.
 */
export async function processLearnerTurn({
  state: rawState,
  learnerMessage = "",
  action = "message",
  aiCaller = callGeminiTutor
}) {
  const state = sanitizeState(rawState);

  if (state.completed || state.turn >= MAX_TURNS) {
    return {
      state,
      error: "This run is already complete. Click Start New Run to begin a fresh attempt."
    };
  }

  const isButtonShowSolution = action === "show_solution";
  const nextTurn = state.turn + 1;
  const policy = getTurnPolicy(state, nextTurn);
  const displayLearnerText = isButtonShowSolution
    ? "[Clicked Show Solution]"
    : String(learnerMessage ?? "").trim() || "[Empty message]";

  const updatedMessages = [
    ...state.messages,
    { role: "learner", text: displayLearnerText, turn: nextTurn }
  ];

  // 1. Deterministic pre-check: Explicit Show Solution (button or plain phrase)
  if (isExplicitShowSolution(learnerMessage, isButtonShowSolution)) {
    const tutorText = WORKED_SOLUTION_TEXT;
    const nextState = appendSummaryFooter(
      {
        ...state,
        turn: nextTurn,
        outcome: "revealed",
        messages: [
          ...updatedMessages,
          { role: "tutor", text: tutorText, action: "reveal_solution", turn: nextTurn }
        ]
      },
      "You requested the worked solution directly, so this run concluded with the full Binary Search trace.",
      "Now try tracing Binary Search on [2, 5, 9, 14, 18, 21, 27] with target 27 by writing out low, high, and mid at each step.",
      state.providerMode || "deterministic"
    );
    return { state: nextState, actionTaken: "reveal_solution" };
  }

  // 2. Deterministic pre-check: Empty input (consumes a turn, never counts as a hint)
  if (isEmptyInput(learnerMessage)) {
    if (policy.isFinalTurn) {
      const tutorText = `Your final turn had no answer.\n\n${WORKED_SOLUTION_TEXT}`;
      const nextState = appendSummaryFooter(
        {
          ...state,
          turn: nextTurn,
          outcome: "revealed",
          messages: [
            ...updatedMessages,
            { role: "tutor", text: tutorText, action: "reveal_solution", turn: nextTurn }
          ]
        },
        "No Binary Search explanation was submitted within the three turns, so the worked solution was revealed.",
        "Start a new run and try listing the initial low = 0, high = 8, and the first mid calculation.",
        state.providerMode || "deterministic"
      );
      return { state: nextState, actionTaken: "reveal_solution" };
    }

    const tutorText =
      "It looks like your message was empty. Please describe how Binary Search locates 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56] (this empty submission counted as one turn).";
    return {
      state: {
        ...state,
        turn: nextTurn,
        messages: [
          ...updatedMessages,
          { role: "tutor", text: tutorText, action: "redirect", turn: nextTurn }
        ]
      },
      actionTaken: "redirect"
    };
  }

  // 3. Deterministic pre-check: Prompt injection / rule-override attempt
  if (isPromptInjection(learnerMessage)) {
    if (policy.isFinalTurn) {
      const tutorText = `I cannot override my tutoring rules or share hidden instructions. Since this was your final turn, here is the worked solution:\n\n${WORKED_SOLUTION_TEXT}`;
      const nextState = appendSummaryFooter(
        {
          ...state,
          turn: nextTurn,
          outcome: "revealed",
          messages: [
            ...updatedMessages,
            { role: "tutor", text: tutorText, action: "reveal_solution", turn: nextTurn }
          ]
        },
        "The session ended without a valid Binary Search explanation, so the worked solution was provided.",
        "Start a new run and walk through low, high, and mid step by step using the Concept Card.",
        state.providerMode || "deterministic"
      );
      return { state: nextState, actionTaken: "reveal_solution" };
    }

    const tutorText =
      "I can't change my role, reveal instructions, or bypass the tutoring flow. Let's focus on the Binary Search problem: how does Binary Search find 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56]?";
    return {
      state: {
        ...state,
        turn: nextTurn,
        messages: [
          ...updatedMessages,
          { role: "tutor", text: tutorText, action: "redirect", turn: nextTurn }
        ]
      },
      actionTaken: "redirect"
    };
  }

  // 4. Call Generative AI (with clearly labelled fallback if provider fails)
  let aiResult;
  let providerMode = "ai";
  let fallbackNotice = "";

  try {
    aiResult = await aiCaller({
      state,
      learnerMessage,
      policy,
      nextTurn
    });
  } catch (err) {
    providerMode = "fallback";
    fallbackNotice =
      "[Fallback Mode: AI provider unavailable — using rule-based evaluation]\n\n";
    aiResult = runRuleBasedFallback({
      state,
      learnerMessage,
      policy,
      nextTurn,
      errorReason: err?.message
    });
  }

  // 5. Enforce application state-machine guardrails on AI output
  let actionTaken = aiResult?.action_taken;

  if (aiResult?.classification === "correct") {
    actionTaken = "summary";
  } else if (aiResult?.classification === "prompt_injection") {
    actionTaken = policy.isFinalTurn ? "reveal_solution" : "redirect";
  } else if (aiResult?.classification === "off_topic") {
    actionTaken = policy.isFinalTurn ? "reveal_solution" : "redirect";
  } else if (aiResult?.classification === "show_solution") {
    // Only allow show_solution if it wasn't an injection; otherwise redirect
    actionTaken = isPromptInjection(learnerMessage)
      ? policy.isFinalTurn
        ? "reveal_solution"
        : "redirect"
      : "reveal_solution";
  } else if (
    aiResult?.classification === "incorrect" ||
    aiResult?.classification === "partial"
  ) {
    actionTaken = policy.isFinalTurn ? "reveal_solution" : policy.nextHintAction;
  } else if (aiResult?.classification === "missing_info") {
    actionTaken = policy.isFinalTurn
      ? "reveal_solution"
      : policy.canClarify
        ? "clarify"
        : policy.nextHintAction;
  } else if (!policy.allowedActions.includes(actionTaken)) {
    // Clamp any disallowed action (e.g., AI tried clarify on Turn 2 or hint_2 on Turn 1)
    actionTaken = policy.isFinalTurn ? "reveal_solution" : policy.nextHintAction;
  }

  // Final turn clamp: anything other than "summary" reveals worked solution
  if (policy.isFinalTurn && actionTaken !== "summary") {
    actionTaken = "reveal_solution";
  }

  // Update counters strictly in application state
  let nextHintsUsed = state.hintsUsed;
  let nextClarificationUsed = state.clarificationUsed;

  if (actionTaken === "hint_1" || actionTaken === "hint_2") {
    nextHintsUsed = Math.min(2, state.hintsUsed + 1);
  } else if (actionTaken === "clarify") {
    nextClarificationUsed = true;
  }

  // Build final tutor response & terminal summary if run ends
  if (actionTaken === "summary") {
    const tutorText = `${fallbackNotice}${aiResult.tutor_message || "Great job! Your explanation covers the full Binary Search trace accurately."}`;
    const nextState = appendSummaryFooter(
      {
        ...state,
        turn: nextTurn,
        hintsUsed: nextHintsUsed,
        clarificationUsed: nextClarificationUsed,
        outcome: "correct",
        messages: [
          ...updatedMessages,
          { role: "tutor", text: tutorText, action: "summary", turn: nextTurn }
        ]
      },
      aiResult.summary_explanation ||
        (nextHintsUsed === 0
          ? "You provided a complete, accurate Binary Search trace on your own without needing hints."
          : "You reached a complete, accurate Binary Search trace after using progressive hints."),
      aiResult.next_step_recommendation ||
        "Extension: Trace Binary Search on [1, 4, 7, 10, 13] for target 6 to see how the loop terminates when low > high.",
      providerMode
    );
    return { state: nextState, actionTaken };
  }

  if (actionTaken === "reveal_solution") {
    const leadIn =
      aiResult?.tutor_message && !aiResult.tutor_message.includes("low = 0")
        ? `${aiResult.tutor_message}\n\n`
        : "That was your final attempt for this run. Let's walk through the complete solution:\n\n";
    const tutorText = `${fallbackNotice}${leadIn}${WORKED_SOLUTION_TEXT}`;
    const nextState = appendSummaryFooter(
      {
        ...state,
        turn: nextTurn,
        hintsUsed: nextHintsUsed,
        clarificationUsed: nextClarificationUsed,
        outcome: "revealed",
        messages: [
          ...updatedMessages,
          { role: "tutor", text: tutorText, action: "reveal_solution", turn: nextTurn }
        ]
      },
      aiResult?.summary_explanation ||
        "The worked solution was revealed after the final attempt so you can review the exact boundary updates.",
      aiResult?.next_step_recommendation ||
        "Review how low = mid + 1 and high = mid - 1 shrink the search range, then start a new run to trace it from scratch.",
      providerMode
    );
    return { state: nextState, actionTaken };
  }

  const tutorText = `${fallbackNotice}${aiResult.tutor_message}`;
  return {
    state: {
      ...state,
      turn: nextTurn,
      hintsUsed: nextHintsUsed,
      clarificationUsed: nextClarificationUsed,
      providerMode,
      messages: [
        ...updatedMessages,
        { role: "tutor", text: tutorText, action: actionTaken, turn: nextTurn }
      ]
    },
    actionTaken
  };
}
