import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const RECURRENCE_TYPES = new Set(['none', 'daily', 'weekly', 'days']);
const WEEK_DAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const PRIORITIES = new Set(['low', 'medium', 'high']);
const DEFAULT_CATEGORY = 'Personal';

export class TaskStore {
  constructor(filePath) {
    this.filePath = filePath;
  }

  async list(filter = 'all') {
    const tasks = await this.#read();

    if (filter === 'active') {
      return tasks.filter((task) => !task.completed);
    }

    if (filter === 'completed') {
      return tasks.filter((task) => task.completed);
    }

    return tasks;
  }

  async create(title, recurrence = { type: 'none', days: [] }, details = {}) {
    const cleanTitle = normalizeTitle(title);
    const cleanRecurrence = normalizeRecurrence(recurrence);
    const priority = normalizePriority(details.priority);
    const category = normalizeCategory(details.category);
    const tasks = await this.#read();
    const now = new Date().toISOString();
    const task = {
      id: randomUUID(),
      title: cleanTitle,
      completed: false,
      recurrence: cleanRecurrence,
      priority,
      category,
      createdAt: now,
      updatedAt: now
    };

    tasks.unshift(task);
    await this.#write(tasks);
    return task;
  }

  async update(id, changes) {
    const tasks = await this.#read();
    const index = tasks.findIndex((task) => task.id === id);

    if (index === -1) {
      return null;
    }

    const nextTask = { ...tasks[index] };

    if (Object.hasOwn(changes, 'title')) {
      nextTask.title = normalizeTitle(changes.title);
    }

    if (Object.hasOwn(changes, 'completed')) {
      if (typeof changes.completed !== 'boolean') {
        throw new ValidationError('Completed must be true or false.');
      }

      nextTask.completed = changes.completed;
    }

    if (Object.hasOwn(changes, 'recurrence')) {
      nextTask.recurrence = normalizeRecurrence(changes.recurrence);
    }

    if (Object.hasOwn(changes, 'priority')) {
      nextTask.priority = normalizePriority(changes.priority);
    }

    if (Object.hasOwn(changes, 'category')) {
      nextTask.category = normalizeCategory(changes.category);
    }

    nextTask.updatedAt = new Date().toISOString();
    tasks[index] = nextTask;
    await this.#write(tasks);
    return nextTask;
  }

  async delete(id) {
    const tasks = await this.#read();
    const nextTasks = tasks.filter((task) => task.id !== id);

    if (nextTasks.length === tasks.length) {
      return false;
    }

    await this.#write(nextTasks);
    return true;
  }

  async clearCompleted() {
    const tasks = await this.#read();
    const nextTasks = tasks.filter((task) => !task.completed);
    const deleted = tasks.length - nextTasks.length;

    if (deleted > 0) {
      await this.#write(nextTasks);
    }

    return deleted;
  }

  async #read() {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      if (error.code === 'ENOENT') {
        return [];
      }

      throw error;
    }
  }

  async #write(tasks) {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(tasks, null, 2)}\n`, 'utf8');
    await rename(tempPath, this.filePath);
  }
}

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

export function normalizeTitle(title) {
  if (typeof title !== 'string') {
    throw new ValidationError('Title is required.');
  }

  const cleanTitle = title.trim();

  if (!cleanTitle) {
    throw new ValidationError('Title cannot be empty.');
  }

  if (cleanTitle.length > 160) {
    throw new ValidationError('Title must be 160 characters or fewer.');
  }

  return cleanTitle;
}

export function normalizeRecurrence(recurrence) {
  if (recurrence == null) {
    return { type: 'none', days: [] };
  }

  if (typeof recurrence !== 'object' || Array.isArray(recurrence)) {
    throw new ValidationError('Repeat settings must be an object.');
  }

  const type = recurrence.type ?? 'none';

  if (!RECURRENCE_TYPES.has(type)) {
    throw new ValidationError('Repeat type must be none, daily, weekly, or days.');
  }

  if (type !== 'days') {
    return { type, days: [] };
  }

  if (!Array.isArray(recurrence.days)) {
    throw new ValidationError('Repeat days must be a list.');
  }

  const days = [...new Set(recurrence.days)];

  if (days.length === 0) {
    throw new ValidationError('Choose at least one day for a custom repeat task.');
  }

  if (days.some((day) => !WEEK_DAYS.has(day))) {
    throw new ValidationError('Repeat days must use valid weekday codes.');
  }

  return { type, days };
}

export function normalizePriority(priority = 'medium') {
  if (priority == null || priority === '') {
    return 'medium';
  }

  if (typeof priority !== 'string' || !PRIORITIES.has(priority)) {
    throw new ValidationError('Priority must be low, medium, or high.');
  }

  return priority;
}

export function normalizeCategory(category = DEFAULT_CATEGORY) {
  if (category == null || category === '') {
    return DEFAULT_CATEGORY;
  }

  if (typeof category !== 'string') {
    throw new ValidationError('Category is required.');
  }

  const cleanCategory = category.trim();

  if (!cleanCategory) {
    return DEFAULT_CATEGORY;
  }

  if (cleanCategory.length > 40) {
    throw new ValidationError('Category must be 40 characters or fewer.');
  }

  return cleanCategory;
}
