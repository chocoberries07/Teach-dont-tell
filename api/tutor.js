/**
 * Vercel Serverless Function: POST /api/tutor
 * Keeps GEMINI_API_KEY strictly on the server side.
 */

import { processLearnerTurn } from "../lib/tutorEngine.js";
import { createInitialState } from "../lib/stateMachine.js";

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, initialState: createInitialState() });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const { state, message, action } = body;

    const result = await processLearnerTurn({
      state,
      learnerMessage: message ?? "",
      action: action === "show_solution" ? "show_solution" : "message"
    });

    if (result.error) {
      return res.status(400).json(result);
    }

    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      error: "Unexpected server error while processing your turn.",
      details: err?.message || "Unknown error"
    });
  }
}
