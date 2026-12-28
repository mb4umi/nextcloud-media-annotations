<?php

declare(strict_types=1);

return [
	'routes' => [
		['name' => 'page#index', 'url' => '/', 'verb' => 'GET'],
	],
	'ocs' => [
		// Annotations
		['name' => 'annotation_api#batch', 'url' => '/api/v1/annotations/batch', 'verb' => 'POST'],
		['name' => 'annotation_api#undoBatch', 'url' => '/api/v1/annotations/batch/undo', 'verb' => 'POST'],
		['name' => 'annotation_api#index', 'url' => '/api/v1/annotations/{fileId}', 'verb' => 'GET'],
		['name' => 'annotation_api#create', 'url' => '/api/v1/annotations', 'verb' => 'POST'],
		['name' => 'annotation_api#update', 'url' => '/api/v1/annotations/{id}', 'verb' => 'PUT'],
		['name' => 'annotation_api#destroy', 'url' => '/api/v1/annotations/{id}', 'verb' => 'DELETE'],
		// Backward-compatible: resolve maps to accept
		['name' => 'annotation_api#resolve', 'url' => '/api/v1/annotations/{id}/resolve', 'verb' => 'POST'],
		['name' => 'annotation_api#accept', 'url' => '/api/v1/annotations/{id}/accept', 'verb' => 'POST'],
		['name' => 'annotation_api#reopen', 'url' => '/api/v1/annotations/{id}/reopen', 'verb' => 'POST'],
		// Public share token endpoints (read + create only)
		['name' => 'public_annotation_api#index', 'url' => '/api/v1/public/{token}/annotations', 'verb' => 'GET'],
		['name' => 'public_annotation_api#create', 'url' => '/api/v1/public/{token}/annotations', 'verb' => 'POST'],
		['name' => 'public_annotation_api#update', 'url' => '/api/v1/public/{token}/annotations/{id}', 'verb' => 'PUT'],
		['name' => 'public_annotation_api#destroy', 'url' => '/api/v1/public/{token}/annotations/{id}', 'verb' => 'DELETE'],
		['name' => 'public_config#get', 'url' => '/api/v1/public/config', 'verb' => 'GET'],
		['name' => 'public_config#getForToken', 'url' => '/api/v1/public/{token}/config', 'verb' => 'GET'],

		// Share-level owner settings (authenticated)
		['name' => 'share_config#get', 'url' => '/api/v1/shares/{shareId}/config', 'verb' => 'GET'],
		['name' => 'share_config#update', 'url' => '/api/v1/shares/{shareId}/config', 'verb' => 'PUT'],
		['name' => 'share_config#getByToken', 'url' => '/api/v1/shares/by-token/{token}/config', 'verb' => 'GET'],
		['name' => 'share_config#updateByToken', 'url' => '/api/v1/shares/by-token/{token}/config', 'verb' => 'PUT'],

		// Folder overview and editor assignment
		['name' => 'status_api#overview', 'url' => '/api/v1/folders/{folderId}/reviews', 'verb' => 'GET'],
		['name' => 'status_api#assign', 'url' => '/api/v1/status/{fileId}/editor', 'verb' => 'PUT'],

		// Media statuses
		['name' => 'status_api#get', 'url' => '/api/v1/status/{fileId}', 'verb' => 'GET'],
		['name' => 'status_api#update', 'url' => '/api/v1/status/{fileId}', 'verb' => 'PUT'],
	],
];
