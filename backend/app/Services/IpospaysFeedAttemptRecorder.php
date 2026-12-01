<?php

namespace App\Services;

use App\Data\MappedIpospaysFeedUpdate;
use App\Models\IpospaysFeedAttempt;
use App\Models\IpospaysFeedEvent;
use App\Models\NormalizedTransaction;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class IpospaysFeedAttemptRecorder
{
    public function __construct(
        private readonly IpospaysFeedPayloadSanitizer $sanitizer,
        private readonly DejavooFeedV1PayloadMapper $mapper,
        private readonly IpospaysFeedUpdateComparator $updateComparator,
    ) {}

    public function record(Request $request, Response $response): void
    {
        try {
            // Only authenticated payload fields are eligible for operational identifiers.
            $payload = $request->attributes->get('ipospays_feed_payload');
            $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];
            $eventId = $this->safeIdentifier($payload['id'] ?? null, 191);
            $event = $eventId === null ? null : IpospaysFeedEvent::query()
                ->where('provider_event_id', $eventId)->first(['id', 'provider_transaction_id', 'error_code']);
            $body = json_decode($response->getContent() ?: '{}', true);
            $authenticated = is_array($payload);
            $rawBody = $authenticated ? $request->getContent() : null;
            [$comparisonReason, $comparisonDetails] = $this->comparison($payload, $event);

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
                'payload_bytes' => $rawBody === null ? null : strlen($rawBody),
                'payload_sha256' => $rawBody === null ? null : hash('sha256', $rawBody),
                'sanitized_payload' => $authenticated
                    ? json_encode($this->sanitizer->sanitize($payload), JSON_PRESERVE_ZERO_FRACTION | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)
                    : null,
                'comparison_reason' => $comparisonReason,
                'comparison_details' => $comparisonDetails,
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

    /** @param array<string, mixed>|null $payload
     * @return array{?string, ?array<string, mixed>}
     */
    private function comparison(?array $payload, ?IpospaysFeedEvent $event): array
    {
        if ($payload === null || $event === null || ($payload['requestType'] ?? null) !== 'U') {
            return [null, null];
        }
        if ($event->error_code === 'event_payload_conflict') {
            $incomingId = $payload['data']['transactionId'] ?? null;

            return $event->provider_transaction_id !== $incomingId
                ? ['provider_transaction_id_mismatch', ['field' => 'data.transactionId', 'original' => $this->safeIdentifier($event->provider_transaction_id, 191), 'incoming' => $this->safeIdentifier($incomingId, 191)]]
                : ['event_payload_changed', ['field' => 'FEED event payload']];
        }
        if ($event->error_code !== 'update_transaction_conflict') {
            return [null, null];
        }

        try {
            $mapped = $this->mapper->map($payload);
            if (! $mapped instanceof MappedIpospaysFeedUpdate) {
                return [null, null];
            }
            $transaction = NormalizedTransaction::query()
                ->where('source', IpospaysFeedProcessor::SOURCE)
                ->where('external_transaction_id', $mapped->providerTransactionId)->first();
            if ($transaction === null) {
                return ['original_transaction_missing', null];
            }
            $mismatch = $this->updateComparator->mismatch($transaction, $mapped);
            if ($mismatch !== null) {
                foreach (['original', 'incoming'] as $key) {
                    $mismatch[$key] = $this->safeComparisonValue($mismatch[$key]);
                }
            }

            return [$mismatch['reason'] ?? null, $mismatch];
        } catch (Throwable) {
            return [null, null];
        }
    }

    private function safeComparisonValue(?string $value): ?string
    {
        return $value !== null
            && ! preg_match('/\A\d{13,19}\z/D', $value)
            && preg_match('/\A[A-Za-z0-9_.:+\-]{1,191}\z/D', $value)
            ? $value : null;
    }

    private function safeIdentifier(mixed $value, int $length): ?string
    {
        return is_string($value)
            && ! preg_match('/\A\d{13,19}\z/D', $value)
            && preg_match('/\A[A-Za-z0-9_.:-]{1,'.$length.'}\z/D', $value)
            ? $value : null;
    }

    private function safeCode(mixed $value): string
    {
        return is_string($value) && preg_match('/\A[a-zA-Z0-9_:-]{1,64}\z/D', $value)
            ? $value : 'unknown';
    }
}
