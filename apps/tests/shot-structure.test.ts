import { expect, it } from 'vitest';
import { editShotStructure, parseScenes } from '../backend/src/production.js';

const shot = (description: string) => ({ description, seconds: 5 });

it('uses global shot positions across scene offsets without editing the source', () => {
  const source = parseScenes([{ title: 'One', shots: [shot('A')] }, { title: 'Two', shots: [shot('B'), shot('C')] }]);
  const moved = editShotStructure(source, { action: 'up', shot: 2 });
  expect(moved.index).toBe(1);
  expect(moved.scenes[1].shots.map((item) => item.description)).toEqual(['C', 'B']);
  expect(source[1].shots.map((item) => item.description)).toEqual(['B', 'C']);
  expect(editShotStructure(moved.scenes, { action: 'remove', shot: 2 }).index).toBe(1);
  expect(() => editShotStructure(source, { action: 'down', shot: 0 })).toThrow(/当前场次/);
});

it('refuses to create a draft above the existing shot limit', () => {
  const source = parseScenes([{ title: 'One', shots: Array.from({ length: 250 }, () => shot('A')) }]);
  expect(() => editShotStructure(source, { action: 'add', scene: 0, description: 'B', seconds: 5 })).toThrow(/250/);
  expect(source[0].shots).toHaveLength(250);
});
