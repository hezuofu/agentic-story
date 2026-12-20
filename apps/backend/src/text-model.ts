import { randomUUID } from 'node:crypto';
import { assistant, Usage, type Model, type ModelRequest, type ModelResponse } from '@agentic-box/core';
import type { StreamEvent } from '@agentic-box/core/types';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { generateText, jsonSchema, streamText, tool, type LanguageModel, type ModelMessage, type ToolSet } from 'ai';

function callOptions(request: ModelRequest, model: LanguageModel) {
  const messages: ModelMessage[] = [];
  if (typeof request.input === 'string') messages.push({ role: 'user', content: request.input });
  else for (const item of request.input) {
    if (item.type === 'message') {
      const content = typeof item.content === 'string' ? item.content : item.content.map((part) => {
        if (part.type !== 'input_text' && part.type !== 'output_text') throw new Error('Unsupported text model message');
        return part.text;
      }).join('\n');
      messages.push({ role: item.role, content });
    } else if (item.type === 'function_call') {
      messages.push({ role: 'assistant', content: [{ type: 'tool-call', toolCallId: item.callId, toolName: item.name, input: JSON.parse(item.arguments) }] });
    } else if (item.type === 'function_call_result') {
      messages.push({ role: 'tool', content: [{ type: 'tool-result', toolCallId: item.callId, toolName: item.name,
        output: { type: 'text', value: typeof item.output === 'string' ? item.output : JSON.stringify(item.output) } }] });
    }
  }
  const tools: ToolSet = {};
  for (const entry of request.tools) {
    if (entry.type !== 'function') throw new Error('Unsupported text model tool');
    tools[entry.name] = tool({ description: entry.description, inputSchema: jsonSchema(entry.parameters as Parameters<typeof jsonSchema>[0]) });
  }
  return { model, system: request.systemInstructions, messages, tools, maxRetries: 0, abortSignal: request.signal, maxOutputTokens: 4096 };
}

type StreamOutput = NonNullable<Extract<StreamEvent, { type: 'response_done' }>['response']['output']>;

function modelResponse(text: string, calls: ReadonlyArray<{ toolName: string; toolCallId: string; input: unknown }>,
  usage: { inputTokens?: number; outputTokens?: number; totalTokens?: number }): ModelResponse & { output: StreamOutput } {
  const output: StreamOutput = [];
  if (text) output.push(assistant(text));
  for (const call of calls) output.push({ type: 'function_call', name: call.toolName, callId: call.toolCallId, arguments: JSON.stringify(call.input), status: 'completed' });
  return { responseId: randomUUID(), output, usage: new Usage({ requests: 1, inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0, totalTokens: usage.totalTokens ?? 0 }) };
}

export function textModel(model: LanguageModel): Model {
  return {
    modelSettingsPolicy: 'adapter',
    async getResponse(request) {
      const result = await generateText(callOptions(request, model));
      if (result.finishReason === 'error' || result.finishReason === 'length') throw new Error('Incomplete model response');
      return modelResponse(result.text, result.toolCalls, result.usage);
    },
    async *getStreamedResponse(request): AsyncIterable<StreamEvent> {
      const response = streamText(callOptions(request, model));
      yield { type: 'response_started' };
      for await (const part of response.fullStream) {
        if (part.type === 'error') throw part.error;
        if (part.type === 'text-delta') yield { type: 'output_text_delta', delta: part.text };
      }
      const reason = await response.finishReason;
      if (reason === 'error' || reason === 'length') throw new Error('Incomplete model response');
      const result = modelResponse(await response.text, await response.toolCalls, await response.usage);
      yield { type: 'response_done', response: { id: result.responseId!, output: result.output,
        usage: { requests: 1, inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens, totalTokens: result.usage.totalTokens } } };
    },
  };
}

export function configuredTextModel(env = process.env) {
  const model = env.STORY_TEXT_MODEL;
  if (!model) return undefined;
  if (env.STORY_TEXT_PROTOCOL === 'anthropic' && env.STORY_TEXT_API_KEY) {
    return textModel(createAnthropic({ apiKey: env.STORY_TEXT_API_KEY, baseURL: env.STORY_TEXT_BASE_URL })(model));
  }
  if (env.STORY_TEXT_PROTOCOL === 'compatible' && env.STORY_TEXT_BASE_URL) {
    return textModel(createOpenAICompatible({ name: 'story', baseURL: env.STORY_TEXT_BASE_URL, apiKey: env.STORY_TEXT_API_KEY })(model));
  }
  throw new Error('Configure STORY_TEXT_PROTOCOL and its endpoint credentials');
}
