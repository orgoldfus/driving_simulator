import assert from 'node:assert/strict';
import test from 'node:test';
import { graffitiWalls, pieces } from '../src/content/graffiti';

test('each painted wall has its own joke and the city features both languages', () => {
  const painted = Array.from(graffitiWalls.values(), i => pieces[i]);
  assert(painted.length >= 100);
  assert.equal(new Set(painted.map(piece => piece.text)).size, painted.length);
  assert.equal(new Set(painted.map(piece => piece.mascot)).size, 32);
  assert(painted.filter(piece => /[א-ת]/.test(piece.text)).length >= 50);
  assert(painted.filter(piece => /[A-Z]/.test(piece.text)).length >= 50);
  for (const {text} of painted) {
    const lines = text.split('/');
    assert(lines.length <= 2 && lines.every(line => line.trim().length > 0), text);
  }
});
