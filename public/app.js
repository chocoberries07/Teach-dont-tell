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

const SUMMARY_LABEL_CLASSES = {
  "Demonstrated Understanding": "label-demonstrated",
  Developing: "label-developing",
  "Getting Started": "label-getting-started"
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
let renderedMessageCount = 0;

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

function createMessageElement(role, metaText, bodyText) {
  const wrapper = document.createElement("div");
  wrapper.className = `msg ${role === "learner" ? "msg-learner" : "msg-tutor"}`;

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  meta.textContent = metaText;

  const body = document.createElement("div");
  body.textContent = bodyText;

  wrapper.append(meta, body);
  return wrapper;
}

function syncChatMessages() {
  if (renderedMessageCount === 0 && chatLogEl.childElementCount === 0) {
    chatLogEl.appendChild(createMessageElement("tutor", ACTION_LABELS.welcome, INITIAL_WELCOME));
  }

  if (state.messages.length <= renderedMessageCount) return;

  const fragment = document.createDocumentFragment();
  for (let i = renderedMessageCount; i < state.messages.length; i += 1) {
    const msg = state.messages[i];
    const meta =
      msg.role === "learner"
        ? `Learner · Turn ${msg.turn || ""}`
        : ACTION_LABELS[msg.action] || "Tutor";
    fragment.appendChild(createMessageElement(msg.role, meta, msg.text));
  }

  chatLogEl.appendChild(fragment);
  renderedMessageCount = state.messages.length;
  chatLogEl.scrollTop = chatLogEl.scrollHeight;
}

function renderSummary() {
  if (!state.completed) {
    summaryCardEl.classList.add("hidden");
    return;
  }

  summaryCardEl.classList.remove("hidden");
  summaryLabelEl.textContent = state.understandingLevel || "";
  summaryLabelEl.className = `summary-label ${SUMMARY_LABEL_CLASSES[state.understandingLevel] || "label-getting-started"}`;
  summaryExplanationEl.textContent = state.summaryExplanation || "";
  summaryNextStepEl.textContent = state.nextStepRecommendation || "";

  if (state.providerMode === "fallback") {
    providerBadgeEl.textContent = "Fallback Mode";
  } else if (state.providerMode === "ai") {
    providerBadgeEl.textContent = "Powered by Gemini AI";
  } else {
    providerBadgeEl.textContent = "Rule-Enforced Flow";
  }
}

function render() {
  turnPillEl.textContent = `Turn: ${state.turn} / 3`;
  hintPillEl.textContent = `Hints: ${state.hintsUsed} / 2`;
  clarifyPillEl.textContent = `Clarification: ${state.clarificationUsed ? 1 : 0} / 1`;

  syncChatMessages();
  renderSummary();

  const controlsDisabled = isBusy || state.completed || state.turn >= 3;
  inputEl.disabled = controlsDisabled;
  sendBtnEl.disabled = controlsDisabled;
  showSolutionBtnEl.disabled = controlsDisabled;
  sendBtnEl.textContent = isBusy ? "Evaluating..." : "Submit Turn";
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
    chatLogEl.appendChild(createMessageElement("tutor", "System Notice", `Error: ${err.message}`));
    chatLogEl.scrollTop = chatLogEl.scrollHeight;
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
  renderedMessageCount = 0;
  isBusy = false;
  inputEl.value = "";
  chatLogEl.replaceChildren();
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
