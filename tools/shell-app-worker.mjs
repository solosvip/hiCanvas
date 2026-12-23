import { workerData } from 'node:worker_threads'
import { buildDevApp } from './swift-shell.mjs'

// On a thread of its own for ./shell-control.mjs `makeApp`: every step of making the bundle holds the thread it is on.
buildDevApp(workerData)
