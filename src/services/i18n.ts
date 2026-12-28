import { translate } from '@nextcloud/l10n'

/**
 *
 * @param text
 * @param parameters
 */
export function tr(text: string, parameters?: Record<string, string | number>): string {
	return translate('mediaannotations', text, parameters)
}
