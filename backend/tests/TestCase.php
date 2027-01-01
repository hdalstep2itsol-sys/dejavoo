<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        $this->forceIsolatedTestEnvironment();

        parent::setUp();

        if (config('database.default') !== 'sqlite'
            || config('database.connections.sqlite.database') !== ':memory:') {
            throw new \RuntimeException('The test suite must use SQLite in-memory, never the development database.');
        }
        if (config('queue.default') !== 'sync') {
            throw new \RuntimeException('The test suite must start with the synchronous queue; individual tests may override it.');
        }
        if (config('mail.default') !== 'array') {
            throw new \RuntimeException('The test suite must start with the in-memory mailer; individual tests may override it.');
        }
    }

    private function forceIsolatedTestEnvironment(): void
    {
        putenv('DB_CONNECTION=sqlite');
        putenv('DB_DATABASE=:memory:');
        putenv('QUEUE_CONNECTION=sync');
        putenv('MAIL_MAILER=array');

        $_ENV['DB_CONNECTION'] = 'sqlite';
        $_ENV['DB_DATABASE'] = ':memory:';
        $_ENV['QUEUE_CONNECTION'] = 'sync';
        $_ENV['MAIL_MAILER'] = 'array';
        $_SERVER['DB_CONNECTION'] = 'sqlite';
        $_SERVER['DB_DATABASE'] = ':memory:';
        $_SERVER['QUEUE_CONNECTION'] = 'sync';
        $_SERVER['MAIL_MAILER'] = 'array';
    }
}
