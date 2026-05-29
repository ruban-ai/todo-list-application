const state = {
  filter: 'all',
  categoryFilter: 'all',
  sort: 'created',
  tasks: [],
  counts: { total: 0, remaining: 0, completed: 0 },
  editingId: null,
  categories: []
};

const DEFAULT_CATEGORIES = ['Personal', 'Work', 'Fitness', 'Errands', 'Finance'];
const CATEGORY_STORAGE_KEY = 'todo.categories';

const elements = {
  form: document.querySelector('#task-form'),
  title: document.querySelector('#task-title'),
  add: document.querySelector('#add-task'),
  repeatDialog: document.querySelector('#repeat-dialog'),
  repeatForm: document.querySelector('#repeat-form'),
  repeatTaskName: document.querySelector('#repeat-task-name'),
  repeatTask: document.querySelector('#repeat-task'),
  repeatFields: document.querySelector('#repeat-fields'),
  repeatFrequency: document.querySelector('#repeat-frequency'),
  repeatDays: document.querySelector('#repeat-days'),
  repeatDayInputs: document.querySelectorAll('#repeat-days input[type="checkbox"]'),
  repeatError: document.querySelector('#repeat-error'),
  repeatCancel: document.querySelector('#repeat-cancel'),
  priority: document.querySelector('#task-priority'),
  category: document.querySelector('#task-category'),
  customCategoryLabel: document.querySelector('#custom-category-label'),
  customCategory: document.querySelector('#custom-category'),
  error: document.querySelector('#form-error'),
  list: document.querySelector('#task-list'),
  empty: document.querySelector('#empty-state'),
  countAll: document.querySelector('#count-all'),
  countActive: document.querySelector('#count-active'),
  countCompleted: document.querySelector('#count-completed'),
  metricRemaining: document.querySelector('#metric-remaining'),
  metricCompleted: document.querySelector('#metric-completed'),
  metricTotal: document.querySelector('#metric-total'),
  clearCompleted: document.querySelector('#clear-completed'),
  sort: document.querySelector('#sort-tasks'),
  viewSummary: document.querySelector('#view-summary'),
  categoryList: document.querySelector('#category-list'),
  filters: document.querySelectorAll('.nav-button[data-filter]')
};

elements.title.addEventListener('input', updateAddButton);
elements.repeatTask.addEventListener('change', updateRepeatControls);
elements.repeatFrequency.addEventListener('change', updateRepeatControls);
elements.category.addEventListener('change', updateCategoryControls);
elements.sort.addEventListener('change', () => {
  state.sort = elements.sort.value;
  render();
});

elements.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = elements.title.value.trim();

  if (!title) {
    showError('Enter a task before adding it.');
    elements.title.focus();
    return;
  }

  openRepeatDialog(title);
});

elements.repeatForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = elements.title.value.trim();

  if (!title) {
    closeRepeatDialog();
    showError('Enter a task before adding it.');
    updateAddButton();
    return;
  }

  let options;

  try {
    options = buildTaskOptions();
  } catch (error) {
    showRepeatError(error.message);
    return;
  }

  await request('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title,
      recurrence: options.recurrence,
      priority: options.priority,
      category: options.category
    })
  });

  addCategory(options.category);
  closeRepeatDialog();
  elements.title.value = '';
  resetRepeatControls();
  updateAddButton();
  await loadTasks();
});

elements.repeatCancel.addEventListener('click', closeRepeatDialog);

elements.filters.forEach((button) => {
  button.addEventListener('click', () => {
    state.filter = button.dataset.filter;
    render();
  });
});

elements.categoryList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-category-filter]');

  if (!button) {
    return;
  }

  state.categoryFilter = button.dataset.categoryFilter;
  render();
});

elements.clearCompleted.addEventListener('click', async () => {
  await request('/api/tasks?completed=true', { method: 'DELETE' });
  await loadTasks();
});

elements.list.addEventListener('click', async (event) => {
  const item = event.target.closest('.task-item');
  const actionButton = event.target.closest('[data-action]');

  if (!item || !actionButton) {
    return;
  }

  const { id } = item.dataset;
  const { action } = actionButton.dataset;

  if (action === 'delete') {
    const task = state.tasks.find((candidate) => candidate.id === id);
    const taskName = task ? `"${task.title}"` : 'this task';

    if (!window.confirm(`Delete ${taskName}?`)) {
      return;
    }

    await request(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await loadTasks();
  }

  if (action === 'edit') {
    state.editingId = id;
    render();
  }
});

elements.list.addEventListener('change', async (event) => {
  if (!event.target.matches('.task-toggle')) {
    return;
  }

  const item = event.target.closest('.task-item');
  await request(`/api/tasks/${encodeURIComponent(item.dataset.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ completed: event.target.checked })
  });
  await loadTasks();
});

elements.list.addEventListener('submit', async (event) => {
  if (!event.target.matches('.edit-form')) {
    return;
  }

  event.preventDefault();
  const item = event.target.closest('.task-item');
  const input = event.target.querySelector('input');
  const title = input.value.trim();

  if (!title) {
    showError('Task title cannot be empty.');
    input.focus();
    return;
  }

  await request(`/api/tasks/${encodeURIComponent(item.dataset.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ title })
  });

  state.editingId = null;
  await loadTasks();
});

elements.list.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !event.target.closest('.edit-form')) {
    return;
  }

  event.preventDefault();
  state.editingId = null;
  showError('');
  render();
});

elements.list.addEventListener('reset', () => {
  state.editingId = null;
  showError('');
  render();
});

async function loadTasks() {
  const data = await request('/api/tasks');
  state.tasks = data.tasks;
  state.counts = data.counts;
  learnCategoriesFromTasks(data.tasks);
  showError('');
  render();
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'content-type': 'application/json',
      ...(options.headers ?? {})
    },
    ...options
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({ error: 'Request failed.' }));
    throw new Error(payload.error ?? 'Request failed.');
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

function render() {
  const visibleTasks = sortTasks(filterTasks(state.tasks), state.sort);

  elements.filters.forEach((button) => {
    button.classList.toggle('active', button.dataset.filter === state.filter);
  });

  elements.countAll.textContent = state.counts.total;
  elements.countActive.textContent = state.counts.remaining;
  elements.countCompleted.textContent = state.counts.completed;
  elements.metricRemaining.textContent = state.counts.remaining;
  elements.metricCompleted.textContent = state.counts.completed;
  elements.metricTotal.textContent = state.counts.total;
  elements.clearCompleted.disabled = state.counts.completed === 0;
  elements.empty.hidden = visibleTasks.length > 0;
  elements.sort.value = state.sort;
  elements.viewSummary.textContent = formatViewSummary(visibleTasks.length);
  renderCategoryNav();
  elements.list.replaceChildren(...visibleTasks.map(renderTask));
}

function filterTasks(tasks) {
  return tasks.filter((task) => {
    const statusMatches =
      state.filter === 'all' ||
      (state.filter === 'active' && !task.completed) ||
      (state.filter === 'completed' && task.completed);
    const categoryMatches = state.categoryFilter === 'all' || task.category === state.categoryFilter;
    return statusMatches && categoryMatches;
  });
}

function renderCategoryNav() {
  const buttons = [
    renderCategoryButton('All categories', 'all', state.tasks.length),
    ...state.categories.map((category) =>
      renderCategoryButton(category, category, state.tasks.filter((task) => task.category === category).length)
    )
  ];

  elements.categoryList.replaceChildren(...buttons);
}

function renderCategoryButton(label, value, count) {
  const button = document.createElement('button');
  button.className = 'category-button';
  button.type = 'button';
  button.dataset.categoryFilter = value;
  button.classList.toggle('active', state.categoryFilter === value);

  const text = document.createElement('span');
  text.textContent = label;

  const badge = document.createElement('span');
  badge.className = 'nav-count';
  badge.textContent = count;

  button.append(text, badge);
  return button;
}

function renderTask(task) {
  const item = document.createElement('li');
  item.className = `task-item${task.completed ? ' completed' : ''}`;
  item.dataset.id = task.id;

  const toggle = document.createElement('input');
  toggle.className = 'task-toggle';
  toggle.type = 'checkbox';
  toggle.checked = task.completed;
  toggle.setAttribute('aria-label', `Mark ${task.title} ${task.completed ? 'incomplete' : 'complete'}`);

  if (state.editingId === task.id) {
    item.append(toggle, renderEditForm(task));
    return item;
  }

  const content = document.createElement('div');
  content.className = 'task-content';

  const title = document.createElement('span');
  title.className = 'task-title';
  title.textContent = task.title;
  content.append(title);

  const meta = document.createElement('div');
  meta.className = 'task-meta';
  meta.append(
    renderBadge(formatPriority(task.priority), `priority-badge ${task.priority ?? 'medium'}`),
    renderBadge(task.category ?? 'Personal', 'category-badge')
  );

  const recurrenceLabel = formatRecurrence(task.recurrence);

  if (recurrenceLabel) {
    meta.append(renderBadge(recurrenceLabel, 'frequency-badge'));
  }

  const edit = document.createElement('button');
  edit.className = 'icon-button';
  edit.type = 'button';
  edit.dataset.action = 'edit';
  edit.title = 'Edit task';
  edit.setAttribute('aria-label', `Edit ${task.title}`);
  edit.append(createIcon('edit'));

  const del = document.createElement('button');
  del.className = 'icon-button delete';
  del.type = 'button';
  del.dataset.action = 'delete';
  del.title = 'Delete task';
  del.setAttribute('aria-label', `Delete ${task.title}`);
  del.append(createIcon('delete'));

  item.append(toggle, content, meta, edit, del);
  return item;
}

function renderEditForm(task) {
  const form = document.createElement('form');
  form.className = 'edit-form';

  const input = document.createElement('input');
  input.value = task.title;
  input.maxLength = 160;
  input.required = true;
  input.setAttribute('aria-label', 'Edit task title');

  const save = document.createElement('button');
  save.className = 'save';
  save.type = 'submit';
  save.textContent = 'Save';

  const cancel = document.createElement('button');
  cancel.className = 'cancel';
  cancel.type = 'reset';
  cancel.textContent = 'Cancel';

  form.append(input, save, cancel);
  queueMicrotask(() => input.focus());
  return form;
}

function formatViewSummary(count) {
  const taskText = `${count} ${count === 1 ? 'task' : 'tasks'}`;
  const categoryText = state.categoryFilter === 'all' ? 'all categories' : state.categoryFilter;
  const statusText = state.filter === 'all' ? 'all statuses' : state.filter;
  return `${taskText} in ${categoryText} (${statusText})`;
}

function showError(message) {
  elements.error.textContent = message;
}

function showRepeatError(message) {
  elements.repeatError.textContent = message;
}

function updateAddButton() {
  elements.add.disabled = elements.title.value.trim().length === 0;
}

function updateRepeatControls() {
  const repeatEnabled = elements.repeatTask.checked;
  const customDaysEnabled = repeatEnabled && elements.repeatFrequency.value === 'days';

  elements.repeatFields.classList.toggle('disabled', !repeatEnabled);
  elements.repeatFrequency.disabled = !repeatEnabled;
  elements.repeatDays.classList.toggle('enabled', customDaysEnabled);
  elements.repeatDays.hidden = !customDaysEnabled;
  elements.repeatDays.disabled = !customDaysEnabled;
  elements.repeatDayInputs.forEach((input) => {
    input.disabled = !customDaysEnabled;
    if (!customDaysEnabled) {
      input.checked = false;
    }
  });
  showRepeatError('');
}

function resetRepeatControls() {
  elements.repeatTask.checked = false;
  elements.repeatFrequency.value = 'daily';
  elements.priority.value = 'medium';
  elements.customCategory.value = '';
  renderCategoryOptions('Personal');
  elements.repeatDayInputs.forEach((input) => {
    input.checked = false;
  });
  updateRepeatControls();
  updateCategoryControls();
}

function openRepeatDialog(title) {
  resetRepeatControls();
  showError('');
  elements.repeatTaskName.textContent = title;

  if (typeof elements.repeatDialog.showModal === 'function') {
    elements.repeatDialog.showModal();
  } else {
    elements.repeatDialog.setAttribute('open', '');
  }

  elements.repeatTask.focus();
}

function closeRepeatDialog() {
  showRepeatError('');

  if (elements.repeatDialog.open && typeof elements.repeatDialog.close === 'function') {
    elements.repeatDialog.close();
  } else {
    elements.repeatDialog.removeAttribute('open');
  }

  elements.title.focus();
}

function buildRecurrence() {
  if (!elements.repeatTask.checked) {
    return { type: 'none', days: [] };
  }

  if (elements.repeatFrequency.value !== 'days') {
    return { type: elements.repeatFrequency.value, days: [] };
  }

  const days = [...elements.repeatDayInputs].filter((input) => input.checked).map((input) => input.value);

  if (days.length === 0) {
    throw new Error('Choose at least one repeat day.');
  }

  return {
    type: 'days',
    days
  };
}

function buildTaskOptions() {
  return {
    recurrence: buildRecurrence(),
    priority: elements.priority.value,
    category: buildCategory()
  };
}

function buildCategory() {
  if (elements.category.value !== 'custom') {
    return elements.category.value;
  }

  const customCategory = elements.customCategory.value.trim();

  if (!customCategory) {
    throw new Error('Enter a custom category name.');
  }

  return customCategory;
}

function updateCategoryControls() {
  const customSelected = elements.category.value === 'custom';
  elements.customCategory.hidden = !customSelected;
  elements.customCategory.disabled = !customSelected;
  elements.customCategoryLabel.hidden = !customSelected;

  if (!customSelected) {
    elements.customCategory.value = '';
  }

  showRepeatError('');
}

function renderCategoryOptions(selectedCategory = elements.category.value || 'Personal') {
  const normalizedSelected = state.categories.includes(selectedCategory) ? selectedCategory : 'Personal';
  const options = [
    ...state.categories.map((category) => ({ value: category, label: category })),
    { value: 'custom', label: 'Custom category' }
  ];

  elements.category.replaceChildren(
    ...options.map((option) => {
      const element = document.createElement('option');
      element.value = option.value;
      element.textContent = option.label;
      return element;
    })
  );
  elements.category.value = normalizedSelected;
  updateCategoryControls();
}

function loadSavedCategories() {
  try {
    const saved = JSON.parse(localStorage.getItem(CATEGORY_STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((category) => typeof category === 'string') : [];
  } catch {
    return [];
  }
}

function saveCategories() {
  try {
    const customCategories = state.categories.filter((category) => !DEFAULT_CATEGORIES.includes(category));
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(customCategories));
  } catch {
    // Category persistence is a convenience feature; tasks still persist through the backend.
  }
}

function addCategory(category) {
  const cleanCategory = category.trim();

  if (!cleanCategory || state.categories.includes(cleanCategory)) {
    return;
  }

  state.categories = [...state.categories, cleanCategory].sort((a, b) => a.localeCompare(b));
  saveCategories();
  renderCategoryOptions(cleanCategory);
}

function learnCategoriesFromTasks(tasks) {
  const taskCategories = tasks
    .map((task) => task.category)
    .filter((category) => typeof category === 'string' && category.trim().length > 0);
  const nextCategories = new Set([...DEFAULT_CATEGORIES, ...state.categories, ...taskCategories]);
  state.categories = [...nextCategories].sort((a, b) => a.localeCompare(b));
  saveCategories();
  renderCategoryOptions(elements.category.value || 'Personal');
}

function formatRecurrence(recurrence) {
  if (!recurrence || recurrence.type === 'none') {
    return '';
  }

  if (recurrence.type === 'daily') {
    return 'Daily';
  }

  if (recurrence.type === 'weekly') {
    return 'Weekly';
  }

  if (recurrence.type === 'days') {
    const labels = {
      mon: 'Mon',
      tue: 'Tue',
      wed: 'Wed',
      thu: 'Thu',
      fri: 'Fri',
      sat: 'Sat',
      sun: 'Sun'
    };
    return recurrence.days.map((day) => labels[day]).filter(Boolean).join(', ');
  }

  return '';
}

function formatPriority(priority = 'medium') {
  const labels = {
    low: 'Low',
    medium: 'Medium',
    high: 'High'
  };
  return labels[priority] ?? labels.medium;
}

function sortTasks(tasks, sort) {
  const priorityRank = { high: 0, medium: 1, low: 2 };
  const frequencyRank = { daily: 0, weekly: 1, days: 2, none: 3 };
  const sorted = [...tasks];

  sorted.sort((a, b) => {
    if (sort === 'priority') {
      return (priorityRank[a.priority ?? 'medium'] ?? 1) - (priorityRank[b.priority ?? 'medium'] ?? 1);
    }

    if (sort === 'category') {
      return (a.category ?? 'Personal').localeCompare(b.category ?? 'Personal');
    }

    if (sort === 'frequency') {
      return (frequencyRank[a.recurrence?.type ?? 'none'] ?? 3) - (frequencyRank[b.recurrence?.type ?? 'none'] ?? 3);
    }

    if (sort === 'title') {
      return a.title.localeCompare(b.title);
    }

    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return sorted;
}

function renderBadge(text, className) {
  const badge = document.createElement('span');
  badge.className = className;
  badge.textContent = text;
  return badge;
}

function createIcon(type) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const paths = {
    edit: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z'],
    delete: ['M3 6h18', 'M8 6V4h8v2', 'M6 6l1 15h10l1-15', 'M10 11v6', 'M14 11v6']
  };

  paths[type].forEach((definition) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', definition);
    svg.append(path);
  });

  return svg;
}

window.addEventListener('unhandledrejection', (event) => {
  showError(event.reason?.message ?? 'Something went wrong.');
});

state.categories = [...new Set([...DEFAULT_CATEGORIES, ...loadSavedCategories()])].sort((a, b) => a.localeCompare(b));
renderCategoryOptions('Personal');
updateAddButton();
updateRepeatControls();
updateCategoryControls();
loadTasks();
