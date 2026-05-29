# To-Do List Application

A small full-stack to-do list app built with Node.js, browser-native JavaScript, and JSON-file persistence.

## Why this stack

- Node's built-in HTTP server keeps the backend easy to run and review without dependency installation.
- A JSON file provides durable persistence while keeping the data model transparent for this exercise.
- Plain HTML, CSS, and JavaScript are enough for the required CRUD and state-management behavior.
- Node's built-in test runner covers the critical backend paths without adding a test framework.

## Features

- Add tasks with validation for empty and overly long input.
- Disable the add action until the input has real text.
- Choose whether a task repeats from an add-task options dialog.
- Mark repeating tasks as daily, weekly, or custom weekdays.
- Assign low, medium, or high priority.
- Assign default or custom categories, with custom categories available for later tasks.
- Sort the task list by newest, priority, category, frequency, or title.
- Toggle tasks complete or incomplete.
- Edit existing task titles.
- Use Enter to submit and Escape to cancel an edit.
- Delete individual tasks.
- Confirm before deleting a task.
- Filter all, active, and completed tasks.
- Display remaining and completed counts.
- Clear all completed tasks.
- Show an empty state when no tasks match the current view.
- Adapt the layout for desktop and mobile screens.
- Persist tasks to `data/tasks.json`.

## Run locally

```bash
npm start
```

Open `http://localhost:3000`.

If PowerShell blocks `npm.ps1`, run:

```bash
npm.cmd start
```

## Run tests

```bash
npm test
```

Or in restricted PowerShell environments:

```bash
npm.cmd test
```

## API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/tasks?filter=all\|active\|completed` | List tasks and counts |
| `POST` | `/api/tasks` | Create a task from `{ "title": "...", "priority": "high", "category": "Work", "recurrence": { "type": "daily" } }` |
| `PATCH` | `/api/tasks/:id` | Update `{ "title": "...", "completed": true, "priority": "low", "category": "Personal", "recurrence": { "type": "days", "days": ["mon"] } }` |
| `DELETE` | `/api/tasks/:id` | Delete one task |
| `DELETE` | `/api/tasks?completed=true` | Clear completed tasks |

## Notes for review

The backend keeps validation and persistence in `src/taskStore.js`, while `src/app.js` owns HTTP routing, JSON responses, and static file serving. The frontend in `public/app.js` treats the backend as the source of truth and reloads state after each write.
