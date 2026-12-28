<?php
declare(strict_types=1);

// Nextcloud's Test\TestCase deletes shares, storages, filecache and data files
// after database tests. Never let a local preview become a PHPUnit test target.
if (getenv('MEDIAANNOTATIONS_TEST_ISOLATED') !== '1') {
	fwrite(STDERR, "Refusing PHPUnit: Nextcloud's test cleanup destroys instance data.\n");
	fwrite(STDERR, "Use an explicitly authorized isolated test instance; persistent previews are not PHPUnit targets.\n");
	exit(1);
}

$ncBootstrap = __DIR__ . '/../../../tests/bootstrap.php';
if (!is_file($ncBootstrap)) {
	fwrite(STDERR, "Nextcloud test bootstrap not found at: {$ncBootstrap}\n");
	fwrite(STDERR, "Run tests from a Nextcloud server checkout, with this app in apps/mediaannotations.\n");
	exit(1);
}

require_once $ncBootstrap;

