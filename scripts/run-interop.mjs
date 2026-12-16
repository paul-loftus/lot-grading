import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
const localPython = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python';
const python =
  process.env.PYTHON ??
  (existsSync(localPython) ? localPython : process.platform === 'win32' ? 'python' : 'python3');
for (const args of [
  ['scripts/verify-dxf.py'],
  ['scripts/verify-dxf.py', '--example'],
  ['scripts/verify-import.py'],
  ['scripts/verify-grade.py'],
  ['scripts/verify-editing.py'],
  ['scripts/verify-layers.py'],
  ['scripts/verify-showcase.py'],
]) {
  const result = spawnSync(python, args, { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
