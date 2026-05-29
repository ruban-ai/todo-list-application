import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createApp } from './app.js';
import { TaskStore } from './taskStore.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, '..');
const port = Number(process.env.PORT ?? 3000);
const store = new TaskStore(join(rootDir, 'data', 'tasks.json'));
const app = createApp({
  store,
  publicDir: join(rootDir, 'public')
});

createServer(app).listen(port, () => {
  console.log(`Todo app running at http://localhost:${port}`);
});
