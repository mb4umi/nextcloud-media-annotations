const path = require('path')
const webpackConfig = require('@nextcloud/webpack-vue-config')

webpackConfig.entry = {
	init: path.resolve(path.join('src', 'init.ts')),
}

if (process.env.NODE_ENV === 'production') {
	// CSS is embedded in JS. Inline CSS maps would ship the original SCSS to every
	// browser even though staging removes the separate JavaScript sourcemaps.
	for (const rule of webpackConfig.module.rules) {
		if (!Array.isArray(rule.use)) continue
		rule.use = rule.use.map(loader => {
			if (loader !== 'css-loader' && loader !== 'sass-loader') return loader
			return {
				loader,
				options: {
					sourceMap: false,
					...(loader === 'sass-loader' ? { sassOptions: { style: 'compressed' } } : {}),
				},
			}
		})
	}
}

// is-svg uses SAX's browser parser, not its optional Node stream adapter.
webpackConfig.resolve.fallback = { ...webpackConfig.resolve.fallback, stream: false }

// Enforce the complete bundle budget; release:check also gates gzip.
webpackConfig.performance = {
	hints: 'error',
	maxAssetSize: 480 * 1024,
	maxEntrypointSize: 480 * 1024,
}

module.exports = webpackConfig
