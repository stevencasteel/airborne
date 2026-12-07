import { copyFileSync, cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
mkdirSync(dist, { recursive: true });
copyFileSync(resolve(root, 'index.html'), resolve(dist, 'index.html'));
copyFileSync(resolve(root, 'styles.css'), resolve(dist, 'styles.css'));
cpSync(resolve(root, 'assets'), resolve(dist, 'assets'), { recursive: true });
