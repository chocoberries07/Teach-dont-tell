const INITIAL_WELCOME =
  "Welcome! Explain step by step how Binary Search locates target 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56]. You have up to 3 turns.";

const ACTION_LABELS = {
  welcome: "Tutor",
  clarify: "Tutor · Clarifying Question",
  hint_1: "Tutor · Hint 1",
  hint_2: "Tutor · Hint 2",
  redirect: "Tutor · Redirect",
  reveal_solution: "Tutor · Worked Solution",
  summary: "Tutor · Evaluation"
};

function createFreshState() {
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

let state = createFreshState();
let isBusy = false;

const chatLogEl = document.getElementById("chat-log");
const turnPillEl = document.getElementById("turn-pill");
const hintPillEl = document.getElementById("hint-pill");
const clarifyPillEl = document.getElementById("clarify-pill");
const summaryCardEl = document.getElementById("summary-card");
const summaryLabelEl = document.getElementById("summary-label");
const summaryExplanationEl = document.getElementById("summary-explanation");
const summaryNextStepEl = document.getElementById("summary-next-step");
const providerBadgeEl = document.getElementById("provider-badge");

const formEl = document.getElementById("tutor-form");
const inputEl = document.getElementById("learner-input");
const sendBtnEl = document.getElementById("send-btn");
const showSolutionBtnEl = document.getElementById("show-solution-btn");
const newRunTopBtnEl = document.getElementById("new-run-top-btn");
const newRunSummaryBtnEl = document.getElementById("new-run-summary-btn");

function appendMessageElement(role, metaText, bodyText) {
  const wrapper = document.createElement("div");
  wrapper.className = `msg ${role === "learner" ? "msg-learner" : "msg-tutor"}`;

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  meta.textContent = metaText;

  const body = document.createElement("div");
  body.textContent = bodyText;

  wrapper.appendChild(meta);
  wrapper.appendChild(body);
  chatLogEl.appendChild(wrapper);
}

function render() {
  turnPillEl.textContent = `Turn: ${state.turn} / 3`;
  hintPillEl.textContent = `Hints: ${state.hintsUsed} / 2`;
  clarifyPillEl.textContent = `Clarification: ${state.clarificationUsed ? 1 : 0} / 1`;

  chatLogEl.innerHTML = "";
  appendMessageElement("tutor", ACTION_LABELS.welcome, INITIAL_WELCOME);

  for (const msg of state.messages) {
    if (msg.role === "learner") {
      appendMessageElement("learner", `Learner · Turn ${msg.turn || ""}`, msg.text);
    } else {
      const label = ACTION_LABELS[msg.action] || "Tutor";
      appendMessageElement("tutor", label, msg.text);
    }
  }

  chatLogEl.scrollTop = chatLogEl.scrollHeight;

  const controlsDisabled = isBusy || state.completed || state.turn >= 3;
  inputEl.disabled = controlsDisabled;
  sendBtnEl.disabled = controlsDisabled;
  showSolutionBtnEl.disabled = controlsDisabled;
  sendBtnEl.textContent = isBusy ? "Evaluating..." : "Submit Turn";

  if (state.completed) {
    summaryCardEl.classList.remove("hidden");
    summaryLabelEl.textContent = state.understandingLevel || "";
    summaryLabelEl.className = "summary-label";

    if (state.understandingLevel === "Demonstrated Understanding") {
      summaryLabelEl.classList.add("label-demonstrated");
    } else if (state.understandingLevel === "Developing") {
      summaryLabelEl.classList.add("label-developing");
    } else {
      summaryLabelEl.classList.add("label-getting-started");
    }

    summaryExplanationEl.textContent = state.summaryExplanation || "";
    summaryNextStepEl.textContent = state.nextStepRecommendation || "";

    if (state.providerMode === "fallback") {
      providerBadgeEl.textContent = "Fallback Mode";
    } else if (state.providerMode === "ai") {
      providerBadgeEl.textContent = "Powered by Gemini AI";
    } else {
      providerBadgeEl.textContent = "Rule-Enforced Flow";
    }
  } else {
    summaryCardEl.classList.add("hidden");
  }
}

async function submitTurn({ message = "", action = "message" }) {
  if (isBusy || state.completed) return;
  isBusy = true;
  render();

  try {
    const response = await fetch("/api/tutor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state, message, action })
    });

    const data = await response.json();
    if (!response.ok || data.error) {
      throw new Error(data.error || "Failed to reach tutor server.");
    }

    state = data.state;
    if (action === "message") {
      inputEl.value = "";
    }
  } catch (err) {
    appendMessageElement("tutor", "System Notice", `Error: ${err.message}`);
  } finally {
    isBusy = false;
    render();
    if (!state.completed) {
      inputEl.focus();
    }
  }
}

function resetRun() {
  state = createFreshState();
  isBusy = false;
  inputEl.value = "";
  render();
  inputEl.focus();
}

formEl.addEventListener("submit", (e) => {
  e.preventDefault();
  submitTurn({ message: inputEl.value, action: "message" });
});

inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    submitTurn({ message: inputEl.value, action: "message" });
  }
});

showSolutionBtnEl.addEventListener("click", () => {
  submitTurn({ message: "", action: "show_solution" });
});

newRunTopBtnEl.addEventListener("click", resetRun);
newRunSummaryBtnEl.addEventListener("click", resetRun);

render();
