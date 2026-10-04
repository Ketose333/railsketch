import { copyFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url))
const destination = fileURLToPath(new URL('../public/maplibre-gl-worker.mjs', import.meta.url))
const sharedSource = fileURLToPath(new URL('../node_modules/maplibre-gl/dist/maplibre-gl-shared.mjs', import.meta.url))
const sharedDestination = fileURLToPath(new URL('../public/maplibre-gl-shared.mjs', import.meta.url))
await mkdir(fileURLToPath(new URL('../public/', import.meta.url)), { recursive: true })
await copyFile(source, destination)
await copyFile(sharedSource, sharedDestination)
