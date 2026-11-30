<?php

namespace App\Services;

use App\Models\IpospaysFeedAttempt;
use App\Models\IpospaysFeedEvent;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class IpospaysFeedAttemptRecorder
{
    public function record(Request $request, Response $response): void
    {
        try {
            // Only authenticated payload fields are eligible for operational identifiers.
            $payload = $request->attributes->get('ipospays_feed_payload');
            $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];
            $eventId = $this->safeIdentifier($payload['id'] ?? null, 191);
            $event = $eventId === null ? null : IpospaysFeedEvent::query()
                ->where('provider_event_id', $eventId)->first(['id']);
            $body = json_decode($response->getContent() ?: '{}', true);

            IpospaysFeedAttempt::query()->create([
                'request_id' => $request->attributes->get('ipospays_feed_request_id'),
                'feed_event_id' => $event?->id,
                'provider_event_id' => $eventId,
                'provider_transaction_id' => $this->safeIdentifier($data['transactionId'] ?? null, 191),
                'tpn' => $this->safeIdentifier($data['tpn'] ?? null, 64),
                'term_id' => $this->safeIdentifier($data['termId'] ?? null, 64),
                'request_type' => $this->safeIdentifier($payload['requestType'] ?? null, 64),
                'processing_stage' => $this->safeCode($request->attributes->get('ipospays_feed_stage', 'authentication')),
                'code' => $this->safeCode($body['code'] ?? 'unknown'),
                'http_status' => $response->getStatusCode(),
                'created_at' => now(),
            ]);
        } catch (Throwable $exception) {
            // Observability must never change the provider acknowledgement.
            Log::warning('iPOSpays FEED attempt could not be recorded.', [
                'request_id' => $request->attributes->get('ipospays_feed_request_id'),
                'exception_class' => $exception::class,
            ]);
        }
    }

    private function safeIdentifier(mixed $value, int $length): ?string
    {
        return is_string($value) && preg_match('/\A[A-Za-z0-9_.:-]{1,'.$length.'}\z/D', $value)
            ? $value : null;
    }

    private function safeCode(mixed $value): string
    {
        return is_string($value) && preg_match('/\A[a-zA-Z0-9_:-]{1,64}\z/D', $value)
            ? $value : 'unknown';
    }
}
