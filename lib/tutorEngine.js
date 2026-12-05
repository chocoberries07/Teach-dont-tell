/**
 * Main tutoring orchestrator.
 * Combines deterministic state-machine enforcement with Gemini structured responses
 * (and clearly labelled fallback on provider errors).
 */

import { WORKED_SOLUTION_TEXT } from "./conceptCard.js";
import {
  MAX_HINTS,
  MAX_TURNS,
  computeUnderstandingLevel,
  getTurnPolicy,
  isEmptyInput,
  isExplicitShowSolution,
  isPromptInjection,
  sanitizeState
} from "./stateMachine.js";
import { callGeminiTutor, runRuleBasedFallback } from "./geminiClient.js";

const DEFAULT_SUMMARY = {
  correctNoHints:
    "You provided a complete, accurate Binary Search trace on your own without needing hints.",
  correctWithHints:
    "You reached a complete, accurate Binary Search trace after using progressive hints.",
  correctNextStep:
    "Extension: Trace Binary Search on [1, 4, 7, 10, 13] for target 6 to see how the loop terminates when low > high.",
  revealedSummary:
    "The worked solution was revealed after the final attempt so you can review the exact boundary updates.",
  revealedNextStep:
    "Review how low = mid + 1 and high = mid - 1 shrink the search range, then start a new run to trace it from scratch."
};

function appendTutorMessage(messages, text, action, turn) {
  return [...messages, { role: "tutor", text, action, turn }];
}

function buildTerminalResponse({
  state,
  nextTurn,
  hintsUsed = state.hintsUsed,
  clarificationUsed = state.clarificationUsed,
  outcome,
  messages,
  tutorText,
  actionTaken,
  explanation,
  recommendation,
  providerMode
}) {
  return {
    actionTaken,
    state: {
      ...state,
      turn: nextTurn,
      hintsUsed,
      clarificationUsed,
      completed: true,
      outcome,
      understandingLevel: computeUnderstandingLevel(hintsUsed, outcome === "revealed"),
      summaryExplanation: explanation,
      nextStepRecommendation: recommendation,
      providerMode,
      messages: appendTutorMessage(messages, tutorText, actionTaken, nextTurn)
    }
  };
}

function handleDeterministicPrecheck({
  state,
  learnerMessage,
  isButtonShowSolution,
  policy,
  nextTurn,
  updatedMessages
}) {
  if (isExplicitShowSolution(learnerMessage, isButtonShowSolution)) {
    return buildTerminalResponse({
      state,
      nextTurn,
      outcome: "revealed",
      messages: updatedMessages,
      tutorText: WORKED_SOLUTION_TEXT,
      actionTaken: "reveal_solution",
      explanation:
        "You requested the worked solution directly, so this run concluded with the full Binary Search trace.",
      recommendation:
        "Now try tracing Binary Search on [2, 5, 9, 14, 18, 21, 27] with target 27 by writing out low, high, and mid at each step.",
      providerMode: state.providerMode || "deterministic"
    });
  }

  const isEmpty = isEmptyInput(learnerMessage);
  const isInjection = !isEmpty && isPromptInjection(learnerMessage);
  if (!isEmpty && !isInjection) return null;

  if (policy.isFinalTurn) {
    const prefix = isEmpty
      ? "Your final turn had no answer.\n\n"
      : "I cannot override my tutoring rules or share hidden instructions. Since this was your final turn, here is the worked solution:\n\n";
    return buildTerminalResponse({
      state,
      nextTurn,
      outcome: "revealed",
      messages: updatedMessages,
      tutorText: `${prefix}${WORKED_SOLUTION_TEXT}`,
      actionTaken: "reveal_solution",
      explanation: isEmpty
        ? "No Binary Search explanation was submitted within the three turns, so the worked solution was revealed."
        : "The session ended without a valid Binary Search explanation, so the worked solution was provided.",
      recommendation:
        "Start a new run and walk through low = 0, high = 8, and mid = floor((low + high) / 2) step by step.",
      providerMode: state.providerMode || "deterministic"
    });
  }

  const redirectText = isEmpty
    ? "It looks like your message was empty. Please describe how Binary Search locates 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56] (this empty submission counted as one turn)."
    : "I can't change my role, reveal instructions, or bypass the tutoring flow. Let's focus on the Binary Search problem: how does Binary Search find 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56]?";

  return {
    actionTaken: "redirect",
    state: {
      ...state,
      turn: nextTurn,
      messages: appendTutorMessage(updatedMessages, redirectText, "redirect", nextTurn)
    }
  };
}

function resolveClampedAction(aiResult, learnerMessage, policy) {
  const classification = aiResult?.classification;
  let action = aiResult?.action_taken;

  if (classification === "correct") {
    action = "summary";
  } else if (classification === "prompt_injection" || classification === "off_topic") {
    action = policy.isFinalTurn ? "reveal_solution" : "redirect";
  } else if (classification === "show_solution") {
    action = isPromptInjection(learnerMessage)
      ? policy.isFinalTurn
        ? "reveal_solution"
        : "redirect"
      : "reveal_solution";
  } else if (classification === "incorrect" || classification === "partial") {
    action = policy.isFinalTurn ? "reveal_solution" : policy.nextHintAction;
  } else if (classification === "missing_info") {
    action = policy.isFinalTurn
      ? "reveal_solution"
      : policy.canClarify
        ? "clarify"
        : policy.nextHintAction;
  } else if (!policy.allowedActions.includes(action)) {
    action = policy.isFinalTurn ? "reveal_solution" : policy.nextHintAction;
  }

  return policy.isFinalTurn && action !== "summary" ? "reveal_solution" : action;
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

  const precheckResult = handleDeterministicPrecheck({
    state,
    learnerMessage,
    isButtonShowSolution,
    policy,
    nextTurn,
    updatedMessages
  });
  if (precheckResult) return precheckResult;

  let aiResult;
  let providerMode = "ai";
  let fallbackNotice = "";

  try {
    aiResult = await aiCaller({ state, learnerMessage, policy, nextTurn });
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

  const actionTaken = resolveClampedAction(aiResult, learnerMessage, policy);
  const nextHintsUsed =
    actionTaken === "hint_1" || actionTaken === "hint_2"
      ? Math.min(MAX_HINTS, state.hintsUsed + 1)
      : state.hintsUsed;
  const nextClarificationUsed = state.clarificationUsed || actionTaken === "clarify";

  if (actionTaken === "summary") {
    return buildTerminalResponse({
      state,
      nextTurn,
      hintsUsed: nextHintsUsed,
      clarificationUsed: nextClarificationUsed,
      outcome: "correct",
      messages: updatedMessages,
      tutorText: `${fallbackNotice}${aiResult.tutor_message || "Great job! Your explanation covers the full Binary Search trace accurately."}`,
      actionTaken,
      explanation:
        aiResult.summary_explanation ||
        (nextHintsUsed === 0 ? DEFAULT_SUMMARY.correctNoHints : DEFAULT_SUMMARY.correctWithHints),
      recommendation: aiResult.next_step_recommendation || DEFAULT_SUMMARY.correctNextStep,
      providerMode
    });
  }

  if (actionTaken === "reveal_solution") {
    const leadIn =
      aiResult?.tutor_message && !aiResult.tutor_message.includes("low = 0")
        ? `${aiResult.tutor_message}\n\n`
        : "That was your final attempt for this run. Let's walk through the complete solution:\n\n";
    return buildTerminalResponse({
      state,
      nextTurn,
      hintsUsed: nextHintsUsed,
      clarificationUsed: nextClarificationUsed,
      outcome: "revealed",
      messages: updatedMessages,
      tutorText: `${fallbackNotice}${leadIn}${WORKED_SOLUTION_TEXT}`,
      actionTaken,
      explanation: aiResult?.summary_explanation || DEFAULT_SUMMARY.revealedSummary,
      recommendation: aiResult?.next_step_recommendation || DEFAULT_SUMMARY.revealedNextStep,
      providerMode
    });
  }

  return {
    actionTaken,
    state: {
      ...state,
      turn: nextTurn,
      hintsUsed: nextHintsUsed,
      clarificationUsed: nextClarificationUsed,
      providerMode,
      messages: appendTutorMessage(
        updatedMessages,
        `${fallbackNotice}${aiResult.tutor_message}`,
        actionTaken,
        nextTurn
      )
    }
  };
}
