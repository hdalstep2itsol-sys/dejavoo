<?php

namespace Tests\Unit;

use App\Services\IpospaysFeedPayloadSanitizer;
use Tests\TestCase;

class IpospaysFeedPayloadSanitizerTest extends TestCase
{
    public function test_allowlisted_values_keep_presence_and_types_while_sensitive_nested_values_are_redacted(): void
    {
        $payload = [
            'id' => 'safe-event', 'requestType' => 'U', 'signature' => 'never-store-this',
            'data' => [
                'amount' => 0.0, 'baseAmount' => null, 'termId' => '',
                'transactionId' => 'safe-transaction', 'deviceModel' => 'TAS865',
                'cardToken' => 'never-store-token', 'customer' => [
                    'email' => 'never-store@example.test', 'nested' => ['pan' => '4111111111111111'],
                ],
            ],
        ];

        $safe = app(IpospaysFeedPayloadSanitizer::class)->sanitize($payload);
        $this->assertArrayNotHasKey('txDate', $safe['data']);
        $this->assertSame(0.0, $safe['data']['amount']);
        $this->assertNull($safe['data']['baseAmount']);
        $this->assertSame('', $safe['data']['termId']);
        $this->assertSame('TAS865', $safe['data']['deviceModel']);
        $this->assertSame('string', $safe['data']['customer']['email']['type']);
        $this->assertTrue($safe['data']['customer']['nested']['pan']['_redacted']);
        $json = json_encode($safe, JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR);
        $this->assertStringContainsString('"amount":0.0', $json);
        foreach (['never-store-this', 'never-store-token', 'never-store@example.test', '4111111111111111'] as $secret) {
            $this->assertStringNotContainsString($secret, $json);
        }
    }

    public function test_unknown_values_and_untrusted_identifiers_cannot_bypass_allowlist(): void
    {
        $safe = app(IpospaysFeedPayloadSanitizer::class)->sanitize([
            'id' => 'client@example.test',
            'data' => ['description' => 'John Smith 4111111111111111', 'termId' => '4111111111111111', 'unknown' => ['deep' => 'private']],
        ]);

        $this->assertTrue($safe['id']['_redacted']);
        $this->assertTrue($safe['data']['description']['_redacted']);
        $this->assertTrue($safe['data']['termId']['_redacted']);
        $this->assertTrue($safe['data']['unknown']['deep']['_redacted']);
    }
}
