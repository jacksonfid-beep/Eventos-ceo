import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./', import.meta.url)) } },
  test: {
    // Os testes de integração compartilham um único banco e fazem TRUNCATE:
    // os arquivos precisam rodar um de cada vez.
    fileParallelism: false,
    testTimeout: 20_000,
  },
})
