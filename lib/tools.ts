import type Anthropic from "@anthropic-ai/sdk";

type Tool = Anthropic.Beta.BetaToolUnion;

export interface FileStore {
  list(): Promise<{ name: string; updatedAt: string }[]>;
  read(name: string): Promise<string | null>;
  write(name: string, content: string): Promise<void>;
  remove(name: string): Promise<boolean>;
}

/** Anthropic-hosted tools: run on Anthropic's side, results come back in the same response. */
export const SERVER_TOOLS: Tool[] = [
  { type: "web_search_20260318", name: "web_search", max_uses: 8 },
  { type: "web_fetch_20260318", name: "web_fetch", max_uses: 8 },
  { type: "code_execution_20260521", name: "code_execution" },
];

interface ClientTool {
  def: Anthropic.Beta.BetaTool;
  /** Risky tools pause the task until the user approves the exact call. */
  risky: boolean;
  run(input: Record<string, unknown>, files: FileStore): Promise<string>;
}

const name = { type: "string", description: "File name, e.g. notes/plan.md", minLength: 1, maxLength: 200 } as const;

const CLIENT_TOOLS: Record<string, ClientTool> = {
  list_files: {
    risky: false,
    def: {
      name: "list_files",
      description: "List the files saved in the user's workspace.",
      input_schema: { type: "object", properties: {}, additionalProperties: false },
      strict: true,
    },
    async run(_input, files) {
      const all = await files.list();
      return all.length ? all.map((f) => `${f.name}  (updated ${f.updatedAt})`).join("\n") : "(no files)";
    },
  },
  read_file: {
    risky: false,
    def: {
      name: "read_file",
      description: "Read a file from the user's workspace.",
      input_schema: { type: "object", properties: { name }, required: ["name"], additionalProperties: false },
      strict: true,
    },
    async run(input, files) {
      const content = await files.read(String(input.name));
      if (content === null) throw new Error(`No file named ${input.name}`);
      return content;
    },
  },
  write_file: {
    risky: false,
    def: {
      name: "write_file",
      description:
        "Create a new file in the user's workspace. Fails if the file exists; use overwrite_file to replace one.",
      input_schema: {
        type: "object",
        properties: { name, content: { type: "string" } },
        required: ["name", "content"],
        additionalProperties: false,
      },
      strict: true,
    },
    async run(input, files) {
      const n = String(input.name);
      if ((await files.read(n)) !== null) throw new Error(`${n} already exists; use overwrite_file`);
      await files.write(n, String(input.content));
      return `Saved ${n}`;
    },
  },
  overwrite_file: {
    risky: true,
    def: {
      name: "overwrite_file",
      description: "Replace the contents of an existing file. Requires the user's approval.",
      input_schema: {
        type: "object",
        properties: { name, content: { type: "string" } },
        required: ["name", "content"],
        additionalProperties: false,
      },
      strict: true,
    },
    async run(input, files) {
      await files.write(String(input.name), String(input.content));
      return `Overwrote ${input.name}`;
    },
  },
  delete_file: {
    risky: true,
    def: {
      name: "delete_file",
      description: "Delete a file from the workspace. Requires the user's approval.",
      input_schema: { type: "object", properties: { name }, required: ["name"], additionalProperties: false },
      strict: true,
    },
    async run(input, files) {
      const ok = await files.remove(String(input.name));
      if (!ok) throw new Error(`No file named ${input.name}`);
      return `Deleted ${input.name}`;
    },
  },
};

export const TOOLS: Tool[] = [...SERVER_TOOLS, ...Object.values(CLIENT_TOOLS).map((t) => t.def)];

export function isRisky(toolName: string): boolean {
  // Unknown tools are treated as risky so nothing unexpected runs unattended.
  return CLIENT_TOOLS[toolName]?.risky ?? true;
}

/** Validate input against the tool's required string fields before running it. */
function validate(tool: ClientTool, input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Error("Input must be an object");
  const schema = tool.def.input_schema as { required?: string[] };
  for (const key of schema.required ?? []) {
    if (typeof (input as Record<string, unknown>)[key] !== "string") throw new Error(`Missing string field: ${key}`);
  }
  return input as Record<string, unknown>;
}

export async function runClientTool(
  call: { id: string; name: string; input: unknown },
  files: FileStore,
): Promise<Anthropic.Beta.BetaToolResultBlockParam> {
  const tool = CLIENT_TOOLS[call.name];
  try {
    if (!tool) throw new Error(`Unknown tool: ${call.name}`);
    const content = await tool.run(validate(tool, call.input), files);
    return { type: "tool_result", tool_use_id: call.id, content };
  } catch (err) {
    return { type: "tool_result", tool_use_id: call.id, content: (err as Error).message, is_error: true };
  }
}

export function declinedResult(id: string, note?: string): Anthropic.Beta.BetaToolResultBlockParam {
  return {
    type: "tool_result",
    tool_use_id: id,
    content: `The user declined this action.${note ? ` Their note: ${note}` : ""} Do not retry it; continue another way or explain what you need.`,
    is_error: true,
  };
}
