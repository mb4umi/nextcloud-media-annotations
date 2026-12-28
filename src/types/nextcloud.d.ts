export {}

declare global {
	const OC: {
		generateUrl: (path: string) => string
		requestToken: string
		getRootPath: () => string
		getCurrentUser?: () => { uid?: string }
	}
}
