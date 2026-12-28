app_name=mediaannotations
build_dir=$(CURDIR)/build
sign_dir=$(build_dir)/sign
cert_dir=$(HOME)/.nextcloud/certificates

all: dev

.PHONY: dev
dev:
	npm run dev

.PHONY: build
build:
	npm run build

.PHONY: lint
lint:
	npm run lint
	npm run stylelint

.PHONY: lint-fix
lint-fix:
	npm run lint:fix
	npm run stylelint:fix

.PHONY: test test-local test-light test-full test-compatibility
test: test-local
test-local:
	npm run test:local
test-light:
	npm run test:light
test-full:
	npm run test:full
test-compatibility:
	npm run test:compatibility

.PHONY: test-php
test-php:
	phpunit -c phpunit.xml

.PHONY: clean
clean:
	rm -rf $(build_dir)
	rm -rf js/
	rm -rf node_modules/
	rm -rf vendor/

.PHONY: deps
deps:
	@if command -v composer >/dev/null 2>&1; then \
		composer install --no-dev; \
	else \
		echo "composer not found; skipping PHP vendor install (optional for this app)."; \
	fi
	npm ci
	npm run build

.PHONY: package
package: deps
	npm run release:package

.PHONY: release-check
release-check:
	npm run release:check

.PHONY: sign
sign: package
	@echo "Sign the app inside a Nextcloud instance:"
	@echo "  occ integrity:sign-app \\"
	@echo "    --privateKey=$(cert_dir)/$(app_name).key \\"
	@echo "    --certificate=$(cert_dir)/$(app_name).crt \\"
	@echo "    --path=$(sign_dir)/$(app_name)"
	@echo ""
	@echo "Then repackage the signed staging directory: npm run release:archive"
