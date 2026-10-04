import { copyFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

await mkdir(fileURLToPath(new URL('../public/', import.meta.url)), { recursive: true })
  await copyFile(source, destination)
