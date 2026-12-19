import { describe, test, expect, vi } from 'vitest';
import { z } from 'zod';
import { Agent, Runner, handoff, tool, type ModelProvider } from '../src';
import { getDefaultModelProvider } from '../src/providers';
import { ScriptedModel, assistantMessage, functionCall } from '../src/testing';

class AdapterModel extends ScriptedModel {
  readonly modelSettingsPolicy = 'adapter' as const;
}

describe('providers', () => {
  test('getDefaultModelProvider', () => {
    expect(() => getDefaultModelProvider()).toThrow();
  });

  test('lets an adapter handle the default model and its settings', async () => {
    const adapter = new AdapterModel([[assistantMessage('default result')]]);
    const getModel = vi.fn(() => adapter);
    const runner = new Runner({
      modelProvider: { getModel },
      tracingDisabled: true,
    });

    const result = await runner.run(new Agent({ name: 'Default' }), 'start');

    expect(result.finalOutput).toBe('default result');
    expect(getModel).toHaveBeenCalledExactlyOnceWith('');
    expect(adapter.firstCall?.request.modelSettings.reasoning).toBeUndefined();
    expect(adapter.firstCall?.request.modelSettings.text).toBeUndefined();
  });

  test.each([false, true])(
    'routes tools and handoffs across adapters (stream=%s)',
    async (stream) => {
      const execute = vi.fn(() => 'lookup result');
      const sourceModel = new AdapterModel([
        [functionCall('lookup', {}, { callId: 'lookup_call' })],
        [functionCall('transfer_to_writer', {}, { callId: 'handoff_call' })],
      ]);
      const targetModel = new AdapterModel([[assistantMessage('finished')]]);
      const target = new Agent({
        name: 'Writer',
        model: 'remote/Writer',
        modelSettings: {
          reasoning: { effort: 'high' },
          providerData: { reasoning: { enabled: true } },
        },
      });
      const source = new Agent({
        name: 'Coordinator',
        tools: [
          tool({
            name: 'lookup',
            description: 'Lookup',
            parameters: z.object({}),
            execute,
          }),
        ],
        handoffs: [handoff(target, { toolNameOverride: 'transfer_to_writer' })],
      });
      const getModel = vi.fn(async (name?: string) => {
        if (name === 'local/Reasoner') return sourceModel;
        if (name === 'remote/Writer') return targetModel;
        throw new Error(`Unknown model: ${name}`);
      });
      const modelProvider: ModelProvider = { getModel };
      const runner = new Runner({
        model: 'local/Reasoner',
        modelProvider,
        tracingDisabled: true,
      });

      const result = await (async () => {
        if (!stream) return runner.run(source, 'start');
        const streamed = await runner.run(source, 'start', { stream: true });
        await streamed.completed;
        return streamed;
      })();

      expect(result.finalOutput).toBe('finished');
      expect(result.lastAgent?.name).toBe('Writer');
      expect(execute).toHaveBeenCalledTimes(1);
      expect(getModel.mock.calls).toEqual([
        ['local/Reasoner'],
        ['local/Reasoner'],
        ['remote/Writer'],
      ]);
      expect(targetModel.firstCall?.request.modelSettings).toMatchObject({
        reasoning: { effort: 'high' },
        providerData: { reasoning: { enabled: true } },
      });
    },
  );
});
