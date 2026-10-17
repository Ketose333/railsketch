import { copyFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

await mkdir(fileURLToPath(new URL('../public/', import.meta.url)), { recursive: true })
for (const name of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) {
  const source = fileURLToPath(new URL(`../node_modules/maplibre-gl/dist/${name}`, import.meta.url))
  const destination = fileURLToPath(new URL(`../public/${name}`, import.meta.url))
  await copyFile(source, destination)
}
