/** Session-local drafts are scoped by the mounting sidebar to one file/revision. */
export type ThreadDrafts = {
	replies: Map<number, { text: string; open: boolean }>
	edits: Map<number, string>
	savingReplies: Set<number>
	savingEdits: Set<number>
}

/** Keep unsaved text outside the thread DOM that filtering and refresh replace. */
export function createThreadDrafts(): ThreadDrafts {
	return { replies: new Map(), edits: new Map(), savingReplies: new Set(), savingEdits: new Set() }
}
