/**
 * Vercel Serverless Function: POST /api/tutor
 * Keeps GEMINI_API_KEY strictly on the server side and validates request payloads.
 */

import { processLearnerTurn } from "../lib/tutorEngine.js";
import { createInitialState } from "../lib/stateMachine.js";

const MAX_MESSAGE_LENGTH = 2000;
const ALLOWED_REQUEST_ACTIONS = new Set(["message", "show_solution"]);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    return res.status(200).json({ ok: true, initialState: createInitialState() });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Request body must be a JSON object." });
    }

    const action = body.action ?? "message";
    if (!ALLOWED_REQUEST_ACTIONS.has(action)) {
      return res.status(400).json({ error: "Invalid action specified." });
    }

    const rawMessage = body.message ?? "";
    if (typeof rawMessage !== "string") {
      return res.status(400).json({ error: "Message must be a string." });
    }
    if (rawMessage.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        error: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`
      });
    }

    const result = await processLearnerTurn({
      state: body.state,
      learnerMessage: rawMessage,
      action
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
