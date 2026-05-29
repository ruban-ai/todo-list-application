import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { TaskStore } from '../src/taskStore.js';

test('API supports task CRUD, filtering, counts, and clearing completed tasks', async () => {
  const fixture = await createFixture();

  try {
    const created = await fixture.json('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Read assignment',
        recurrence: { type: 'daily' },
        priority: 'high',
        category: 'Work'
      })
    });

    assert.equal(created.status, 201);
    assert.equal(created.body.task.title, 'Read assignment');
    assert.deepEqual(created.body.task.recurrence, { type: 'daily', days: [] });
    assert.equal(created.body.task.priority, 'high');
    assert.equal(created.body.task.category, 'Work');

    const emptyTitle = await fixture.json('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({ title: ' ' })
    });

    assert.equal(emptyTitle.status, 400);
    assert.match(emptyTitle.body.error, /empty/i);

    const updated = await fixture.json(`/api/tasks/${created.body.task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed: true, title: 'Read updated assignment' })
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.task.completed, true);
    assert.equal(updated.body.task.title, 'Read updated assignment');

    const completed = await fixture.json('/api/tasks?filter=completed');
    assert.equal(completed.status, 200);
    assert.equal(completed.body.tasks.length, 1);
    assert.equal(completed.body.counts.remaining, 0);
    assert.equal(completed.body.counts.completed, 1);

    const cleared = await fixture.json('/api/tasks?completed=true', { method: 'DELETE' });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.deleted, 1);

    const all = await fixture.json('/api/tasks');
    assert.equal(all.body.tasks.length, 0);
  } finally {
    await fixture.close();
  }
});

test('API returns useful errors for unknown tasks, invalid filters, and bad JSON', async () => {
  const fixture = await createFixture();

  try {
    const missing = await fixture.json('/api/tasks/missing-id', {
      method: 'PATCH',
      body: JSON.stringify({ title: 'Nope' })
    });
    assert.equal(missing.status, 404);

    const badFilter = await fixture.json('/api/tasks?filter=archived');
    assert.equal(badFilter.status, 400);

    const badJson = await fixture.json('/api/tasks', {
      method: 'POST',
      body: '{not valid'
    });
    assert.equal(badJson.status, 400);
    assert.match(badJson.body.error, /json/i);

    const badRecurrence = await fixture.json('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({ title: 'Repeat badly', recurrence: { type: 'days', days: [] } })
    });
    assert.equal(badRecurrence.status, 400);
    assert.match(badRecurrence.body.error, /day/i);

    const badPriority = await fixture.json('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({ title: 'Prioritize badly', priority: 'urgent' })
    });
    assert.equal(badPriority.status, 400);
    assert.match(badPriority.body.error, /priority/i);
  } finally {
    await fixture.close();
  }
});

async function createFixture() {
  const dir = await mkdtemp(join(tmpdir(), 'todo-api-'));
  const store = new TaskStore(join(dir, 'tasks.json'));
  const server = createServer(createApp({ store }));

  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  return {
    async json(path, options = {}) {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        headers: { 'content-type': 'application/json' },
        ...options
      });
      const text = await response.text();
      return {
        status: response.status,
        body: text ? JSON.parse(text) : null
      };
    },
    async close() {
      await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
      await rm(dir, { recursive: true, force: true });
    }
  };
}
