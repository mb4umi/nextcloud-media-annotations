# Local counterpart of the Nextcloud 33 CI PHP/database matrix.
ARG PHP_VERSION=8.4
FROM php:${PHP_VERSION}-cli-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends \
    libfreetype6-dev libjpeg62-turbo-dev libpng-dev \
    libicu-dev libpq-dev libzip-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j4 bcmath gd intl pdo_mysql pdo_pgsql zip \
    && pecl install apcu-5.1.28 && docker-php-ext-enable apcu \
    && printf 'apc.enable_cli=1\nmemory_limit=512M\n' > /usr/local/etc/php/conf.d/matrix.ini \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /var/www/html
