export type LinkifiedPart =
	| { type: 'text'; text: string }
	| { type: 'link'; text: string; href: string }

const URL_RE = /(?:https?:\/\/|www\.)[^\s<]+/g
const TRAIL_PUNCT_RE = /[)\].,!?:;]+$/

/**
 *
 * @param raw
 */
function toHref(raw: string): string {
	return raw.startsWith('www.') ? `https://${raw}` : raw
}

/**
 *
 * @param raw
 */
function trimTrailingPunct(raw: string): { core: string; trailing: string } {
	let core = raw
	let trailing = ''
	// peel repeatedly so "...))" is handled
	while (TRAIL_PUNCT_RE.test(core)) {
		const next = core.replace(TRAIL_PUNCT_RE, '')
		trailing = core.slice(next.length) + trailing
		core = next
	}
	return { core, trailing }
}

/**
 *
 * @param text
 */
export function linkify(text: string): LinkifiedPart[] {
	if (!text) return [{ type: 'text', text: '' }]

	const parts: LinkifiedPart[] = []
	let lastIdx = 0

	for (const m of text.matchAll(URL_RE)) {
		const start = m.index ?? 0
		const raw = m[0]
		if (start > lastIdx) {
			parts.push({ type: 'text', text: text.slice(lastIdx, start) })
		}

		const { core, trailing } = trimTrailingPunct(raw)
		if (core) {
			parts.push({ type: 'link', text: core, href: toHref(core) })
		} else {
			parts.push({ type: 'text', text: raw })
		}
		if (trailing) {
			parts.push({ type: 'text', text: trailing })
		}

		lastIdx = start + raw.length
	}

	if (lastIdx < text.length) {
		parts.push({ type: 'text', text: text.slice(lastIdx) })
	}

	return parts.length ? parts : [{ type: 'text', text }]
}
