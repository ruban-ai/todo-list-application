import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { ValidationError } from './taskStore.js';

// #region agent log
function debugLog(hypothesisId, location, message, data) {
  fetch('http://127.0.0.1:7780/ingest/75723a16-e3c9-4bcc-981a-0bc055d4e3a0', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '052dfc' },
    body: JSON.stringify({ sessionId: '052dfc', hypothesisId, location, message, data, timestamp: Date.now() })
  }).catch(() => {});
}
// #endregion

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };
const STATIC_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

export function createApp({ store, publicDir }) {
  const resolvedPublicDir = publicDir ? resolve(publicDir) : null;

  return async function app(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      // #region agent log
      debugLog('request', 'src/app.js:app', 'incoming request', { method: req.method, path: url.pathname, search: url.search });
      // #endregion

      if (url.pathname.startsWith('/api/tasks')) {
        await handleTasks(req, res, url, store);
        return;
      }

      if (resolvedPublicDir) {
        await serveStatic(req, res, url, resolvedPublicDir);
        return;
      }

      sendJson(res, 404, { error: 'Not found.' });
    } catch (error) {
      if (error instanceof ValidationError) {
        sendJson(res, 400, { error: error.message });
        return;
      }

      if (error instanceof SyntaxError) {
        sendJson(res, 400, { error: 'Request body must be valid JSON.' });
        return;
      }

      console.error(error);
      sendJson(res, 500, { error: 'Unexpected server error.' });
    }
  };
}

async function handleTasks(req, res, url, store) {
  const taskId = getTaskId(url.pathname);

  if (req.method === 'GET' && url.pathname === '/api/tasks') {
    const filter = url.searchParams.get('filter') ?? 'all';

    if (!['all', 'active', 'completed'].includes(filter)) {
      sendJson(res, 400, { error: 'Filter must be all, active, or completed.' });
      return;
    }

    const allTasks = await store.list('all');
    const tasks = filter === 'all' ? allTasks : await store.list(filter);
    // #region agent log
    debugLog('A/D', 'src/app.js:handleTasks:GET', 'list result', { filter, returned: tasks.length, total: allTasks.length, remaining: allTasks.filter((t) => !t.completed).length, completed: allTasks.filter((t) => t.completed).length });
    // #endregion
    sendJson(res, 200, {
      tasks,
      counts: {
        total: allTasks.length,
        remaining: allTasks.filter((task) => !task.completed).length,
        completed: allTasks.filter((task) => task.completed).length
      }
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/tasks') {
    const body = await readJson(req);
    // #region agent log
    debugLog('E', 'src/app.js:handleTasks:POST', 'create input', { title: body.title, recurrence: body.recurrence, priority: body.priority, category: body.category });
    // #endregion
    const task = await store.create(body.title, body.recurrence, {
      priority: body.priority,
      category: body.category
    });
    // #region agent log
    debugLog('E', 'src/app.js:handleTasks:POST', 'create result', { id: task.id, title: task.title, recurrence: task.recurrence, priority: task.priority, category: task.category });
    // #endregion
    sendJson(res, 201, { task });
    return;
  }

  if (req.method === 'PATCH' && taskId) {
    const body = await readJson(req);
    // #region agent log
    debugLog('C/general', 'src/app.js:handleTasks:PATCH', 'update input', { taskId, changes: body });
    // #endregion
    const task = await store.update(taskId, {
      ...(Object.hasOwn(body, 'title') ? { title: body.title } : {}),
      ...(Object.hasOwn(body, 'completed') ? { completed: body.completed } : {}),
      ...(Object.hasOwn(body, 'recurrence') ? { recurrence: body.recurrence } : {}),
      ...(Object.hasOwn(body, 'priority') ? { priority: body.priority } : {}),
      ...(Object.hasOwn(body, 'category') ? { category: body.category } : {})
    });

    if (!task) {
      sendJson(res, 404, { error: 'Task not found.' });
      return;
    }

    sendJson(res, 200, { task });
    return;
  }

  if (req.method === 'DELETE' && taskId) {
    // #region agent log
    debugLog('general', 'src/app.js:handleTasks:DELETE', 'delete one', { taskId });
    // #endregion
    const deleted = await store.delete(taskId);

    if (!deleted) {
      sendJson(res, 404, { error: 'Task not found.' });
      return;
    }

    sendJson(res, 204);
    return;
  }

  if (req.method === 'DELETE' && url.pathname === '/api/tasks') {
    if (url.searchParams.get('completed') !== 'true') {
      sendJson(res, 400, { error: 'Use completed=true to clear completed tasks.' });
      return;
    }

    const deleted = await store.clearCompleted();
    sendJson(res, 200, { deleted });
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' });
}

function getTaskId(pathname) {
  const match = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function readJson(req) {
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function sendJson(res, status, payload = null) {
  res.writeHead(status, JSON_HEADERS);
  res.end(payload === null ? '' : JSON.stringify(payload));
}

async function serveStatic(req, res, url, publicDir) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const requestedPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const decodedPath = decodeURIComponent(requestedPath);
  const filePath = normalize(join(publicDir, decodedPath));

  if (!filePath.startsWith(publicDir)) {
    sendJson(res, 403, { error: 'Forbidden.' });
    return;
  }

  try {
    const fileStat = await stat(filePath);

    if (!fileStat.isFile()) {
      sendJson(res, 404, { error: 'Not found.' });
      return;
    }

    res.writeHead(200, {
      'content-length': fileStat.size,
      'content-type': STATIC_TYPES[extname(filePath)] ?? 'application/octet-stream',
      // #region agent log
      'cache-control': 'no-store'
      // #endregion
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    createReadStream(filePath).pipe(res);
  } catch (error) {
    if (error.code === 'ENOENT') {
      sendJson(res, 404, { error: 'Not found.' });
      return;
    }

    throw error;
  }
}
