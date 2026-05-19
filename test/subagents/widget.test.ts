import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { SubagentWidgetManager } from "../../src/subagents/widget.ts";
import type { RunningSubagent } from "../../src/subagents/runtime-types.ts";

function stripAnsi(text: string): string {
  return text.replace(/\u001b\[[0-9;]*m/g, "");
}

describe("widget manager direct module tests", () => {
  it("renders nothing when no subagents are running", () => {
    const widget = new SubagentWidgetManager(() => []);
    assert.deepEqual(widget.renderForTest(), []);
  });

  it("renders the updated agent summary layout", () => {
    const running: RunningSubagent = {
      id: "child-1",
      name: "Research",
      agent: "researcher",
      task: "Inspect the auth module for session handling and return a concise report.",
      title: "Auth session review",
      mode: "background",
      executionState: "running",
      deliveryState: "detached",
      parentClosePolicy: "terminate",
      blocking: false,
      async: true,
      startTime: Date.now() - 1500,
      sessionFile: "/tmp/child-1.jsonl",
      messageCount: 3,
      toolUses: 1,
      pendingToolCount: 1,
      activity: "reading auth module",
    };

    const widget = new SubagentWidgetManager(() => [running]);
    const lines = widget.renderForTest(120).join("\n");

    assert.match(lines, /^ ● Agents 1\/1 running · 1\.5s/m);
    assert.match(lines, /^ └─ ◜ Research \[researcher\]/m);
    assert.doesNotMatch(lines, /└─ [-\\|/] Research \[researcher\]/);
    assert.match(lines, /1 tool use/);
    assert.doesNotMatch(lines, /3 messages/);
    assert.match(lines, /Auth session review/);
    assert.doesNotMatch(lines, /return a concise report/);
    assert.match(lines, /reading auth module/);
    assert.doesNotMatch(lines, /\[detached\]/);
  });

  it("insets widget lines without exceeding the terminal width", () => {
    const running: RunningSubagent = {
      id: "child-1",
      name: "Research",
      agent: "researcher",
      task: "Inspect a module with a deliberately long description for truncation.",
      title: "A deliberately long title that should be truncated inside padded width",
      mode: "background",
      executionState: "running",
      deliveryState: "detached",
      parentClosePolicy: "terminate",
      blocking: false,
      async: true,
      startTime: Date.now(),
      sessionFile: "/tmp/child-1.jsonl",
      activity: "reading a very long module path and summarizing relevant details",
    };

    const widget = new SubagentWidgetManager(() => [running]);
    const lines = widget.renderForTest(32);

    assert.ok(lines.length > 0);
    assert.ok(lines.every((line) => line.startsWith(" ")));
    assert.ok(lines.every((line) => stripAnsi(line).length <= 32));
  });

  it("uses native totalTokens and caps ctx at 100%", () => {
    const dir = mkdtempSync(join(tmpdir(), "widget-test-"));
    const sessionFile = join(dir, "child.jsonl");
    writeFileSync(
      sessionFile,
      `${JSON.stringify({
        type: "message",
        message: {
          role: "assistant",
          provider: "anthropic",
          model: "anthropic/test-model",
          usage: { totalTokens: 150, input: 120, output: 40 },
          content: [{ type: "text", text: "Done" }],
        },
      })}\n`,
    );

    const running: RunningSubagent = {
      id: "child-ctx",
      name: "Ctx",
      agent: "researcher",
      task: "Check usage",
      mode: "background",
      executionState: "running",
      deliveryState: "detached",
      parentClosePolicy: "terminate",
      blocking: false,
      async: true,
      startTime: Date.now(),
      sessionFile,
      modelContextWindow: 100,
    };

    const widget = new SubagentWidgetManager(() => [running]);
    (widget as any).refreshRunningSubagentState(running);

    assert.equal(running.contextLabel, "100.0%/100 ctx");
  });

  it("shows model label from launch-time info", () => {
    const running: RunningSubagent = {
      id: "child-model",
      name: "Research",
      agent: "researcher",
      task: "Check model",
      mode: "background",
      executionState: "running",
      deliveryState: "detached",
      parentClosePolicy: "terminate",
      blocking: false,
      async: true,
      startTime: Date.now(),
      sessionFile: "/tmp/child-model.jsonl",
      launchModel: "claude-sonnet-4-20250514",
      launchProvider: "anthropic",
    };

    const widget = new SubagentWidgetManager(() => [running]);
    (widget as any).refreshRunningSubagentState(running);

    assert.equal(running.modelLabel, "anthropic/claude-sonnet-4-20250514");

    const lines = widget.renderForTest(120).join("\n");
    assert.match(lines, /anthropic\/claude-sonnet-4-20250514/);
  });

  it("shows model label from session data", () => {
    const dir = mkdtempSync(join(tmpdir(), "widget-test-"));
    const sessionFile = join(dir, "child-model-session.jsonl");
    writeFileSync(
      sessionFile,
      `${JSON.stringify({
        type: "message",
        message: {
          role: "assistant",
          provider: "openrouter",
          model: "openrouter/deepseek-v3",
          usage: { totalTokens: 50 },
          content: [{ type: "text", text: "Done" }],
        },
      })}\n`,
    );

    const running: RunningSubagent = {
      id: "child-model-session",
      name: "Research",
      agent: "researcher",
      task: "Check model",
      mode: "background",
      executionState: "running",
      deliveryState: "detached",
      parentClosePolicy: "terminate",
      blocking: false,
      async: true,
      startTime: Date.now(),
      sessionFile,
    };

    const widget = new SubagentWidgetManager(() => [running]);
    (widget as any).refreshRunningSubagentState(running);

    assert.equal(running.modelLabel, "openrouter/deepseek-v3");

    const lines = widget.renderForTest(120).join("\n");
    assert.match(lines, /openrouter\/deepseek-v3/);
  });

  it("does not show model label when no model info is available", () => {
    const running: RunningSubagent = {
      id: "child-nomodel",
      name: "Research",
      agent: "researcher",
      task: "No model",
      mode: "background",
      executionState: "running",
      deliveryState: "detached",
      parentClosePolicy: "terminate",
      blocking: false,
      async: true,
      startTime: Date.now(),
      sessionFile: "/tmp/child-nomodel.jsonl",
    };

    const widget = new SubagentWidgetManager(() => [running]);
    (widget as any).refreshRunningSubagentState(running);

    assert.equal(running.modelLabel, undefined);

    const lines = widget.renderForTest(120).join("\n");
    // Should still render the agent badge but no model
    assert.match(lines, /\[researcher\]/);
    assert.doesNotMatch(lines, /undefined/);
  });

  it("deduplicates provider prefix when model already includes it", () => {
    const running: RunningSubagent = {
      id: "child-dedup",
      name: "Research",
      agent: "researcher",
      task: "Dedup test",
      mode: "background",
      executionState: "running",
      deliveryState: "detached",
      parentClosePolicy: "terminate",
      blocking: false,
      async: true,
      startTime: Date.now(),
      sessionFile: "/tmp/child-dedup.jsonl",
      launchModel: "anthropic/claude-sonnet-4-20250514",
      launchProvider: "anthropic",
    };

    const widget = new SubagentWidgetManager(() => [running]);
    (widget as any).refreshRunningSubagentState(running);

    // Should not produce anthropic/anthropic/claude-sonnet-4-20250514
    assert.equal(running.modelLabel, "anthropic/claude-sonnet-4-20250514");
  });

  it("prefers session data over launch-time model info", () => {
    const dir = mkdtempSync(join(tmpdir(), "widget-test-"));
    const sessionFile = join(dir, "child-override.jsonl");
    writeFileSync(
      sessionFile,
      `${JSON.stringify({
        type: "message",
        message: {
          role: "assistant",
          provider: "openrouter",
          model: "openrouter/deepseek-v3",
          usage: { totalTokens: 50 },
          content: [{ type: "text", text: "Done" }],
        },
      })}\n`,
    );

    const running: RunningSubagent = {
      id: "child-override",
      name: "Research",
      agent: "researcher",
      task: "Override test",
      mode: "background",
      executionState: "running",
      deliveryState: "detached",
      parentClosePolicy: "terminate",
      blocking: false,
      async: true,
      startTime: Date.now(),
      sessionFile,
      launchModel: "claude-sonnet-4-20250514",
      launchProvider: "anthropic",
    };

    const widget = new SubagentWidgetManager(() => [running]);
    (widget as any).refreshRunningSubagentState(running);

    // Session data should win over launch-time model
    assert.equal(running.modelLabel, "openrouter/deepseek-v3");
  });
});
