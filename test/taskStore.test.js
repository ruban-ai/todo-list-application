import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStore, ValidationError } from '../src/taskStore.js';

test('TaskStore creates, lists, updates, filters, deletes, and persists tasks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'todo-store-'));
  const filePath = join(dir, 'tasks.json');

  try {
    const store = new TaskStore(filePath);
    const first = await store.create(
      '  Write tests  ',
      { type: 'days', days: ['mon', 'wed', 'mon'] },
      { priority: 'high', category: 'Work' }
    );
    const second = await store.create('Ship app');

    assert.equal(first.title, 'Write tests');
    assert.equal(first.completed, false);
    assert.deepEqual(first.recurrence, { type: 'days', days: ['mon', 'wed'] });
    assert.equal(first.priority, 'high');
    assert.equal(first.category, 'Work');
    assert.equal(second.priority, 'medium');
    assert.equal(second.category, 'Personal');
    assert.deepEqual(
      (await store.list()).map((task) => task.title),
      ['Ship app', 'Write tests']
    );

    await store.update(first.id, { completed: true, title: 'Write better tests' });
    assert.deepEqual(
      (await store.list('completed')).map((task) => task.title),
      ['Write better tests']
    );
    assert.deepEqual(
      (await store.list('active')).map((task) => task.id),
      [second.id]
    );

    const reloaded = new TaskStore(filePath);
    assert.equal((await reloaded.list()).length, 2);

    assert.equal(await reloaded.delete(second.id), true);
    assert.equal(await reloaded.clearCompleted(), 1);
    assert.deepEqual(await reloaded.list(), []);

    const raw = await readFile(filePath, 'utf8');
    assert.deepEqual(JSON.parse(raw), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('TaskStore rejects invalid titles and completed values', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'todo-store-'));

  try {
    const store = new TaskStore(join(dir, 'tasks.json'));

    await assert.rejects(() => store.create('   '), ValidationError);

    const task = await store.create('Valid task');
    await assert.rejects(() => store.update(task.id, { completed: 'yes' }), ValidationError);
    await assert.rejects(() => store.update(task.id, { title: ' '.repeat(3) }), ValidationError);
    await assert.rejects(() => store.create('Bad repeat', { type: 'days', days: [] }), ValidationError);
    await assert.rejects(() => store.create('Bad repeat', { type: 'monthly', days: [] }), ValidationError);
    await assert.rejects(
      () => store.create('Bad priority', { type: 'none' }, { priority: 'urgent' }),
      ValidationError
    );
    await assert.rejects(
      () => store.create('Bad category', { type: 'none' }, { category: 'x'.repeat(41) }),
      ValidationError
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
