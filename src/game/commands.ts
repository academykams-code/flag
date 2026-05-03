import type { CommandType } from "./types";

export interface ParsedCommand {
  type: CommandType;
  arg?: string;
}

export function parseCommand(text: string): ParsedCommand | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("!")) return null;
  const lower = trimmed.toLowerCase();

  if (lower.startsWith("!boost")) return { type: "boost" };
  if (lower.startsWith("!shield")) return { type: "shield" };
  if (lower.startsWith("!heal")) return { type: "heal" };
  if (lower.startsWith("!flag")) {
    const arg = trimmed.slice(5).trim();
    return { type: "flag", arg };
  }
  return null;
}

export const COMMAND_COOLDOWN_MS = 8000;
