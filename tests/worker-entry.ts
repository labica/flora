/** Runs in a worker thread with no DOM: grows an ornament and posts back its SVG and scene. */
import { parentPort, workerData } from 'node:worker_threads';
import { flora } from '../src/index.ts';

const art = flora(workerData);
parentPort!.postMessage({ svg: art.toSVG(), scene: art.scene, hasDocument: typeof (globalThis as { document?: unknown }).document !== 'undefined' });
