import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		environment: 'node',
		exclude: [
			'**/node_modules/**',
			'**/build/**',
			'**/vendor/**',
			'**/e2e/**',
			// Tooling uses Node's test runner; do not execute it as a Vitest suite.
			'**/test/tooling/**',
		],
	},
})

