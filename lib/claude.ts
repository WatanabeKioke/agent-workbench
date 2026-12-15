import Anthropic from "@anthropic-ai/sdk";
import { REQUEST_DEFAULTS, type CallClaude } from "./agent.ts";

let client: Anthropic | null = null;

export const callClaude: CallClaude = async ({ messages, container }) => {
  client ??= new Anthropic();
  return client.beta.messages.create({
    ...REQUEST_DEFAULTS,
    tools: [...REQUEST_DEFAULTS.tools],
    betas: [...REQUEST_DEFAULTS.betas],
    model: process.env.CLAUDE_MODEL || "claude-opus-5-5",
    messages,
    ...(container ? { container } : {}),
  });
};
