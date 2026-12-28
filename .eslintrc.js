module.exports = {
	extends: ['@nextcloud/eslint-config/typescript'],
	rules: {
		// TypeScript carries parameter names/types. Require useful summaries rather
		// than duplicate @param boilerplate on internal DOM helpers.
		'jsdoc/require-param-description': 'off',
		'jsdoc/require-param': 'off',
	},
}
