<?php

namespace App\Data;

use App\Enums\IpospaysFeedEventStatus;
use App\Enums\NormalizedTransactionType;
use Carbon\CarbonImmutable;

/**
 * A provider update is a receipt, not a new financial transaction.
 * Supplied immutable fields are compared with the original transaction;
 * receipt-only fields do not change its financial or trailer records.
 */
final readonly class MappedIpospaysFeedUpdate
{
    public function __construct(
        public string $providerEventId,
        public string $providerTransactionId,
        public ?string $tpn,
        public ?string $termId,
        public string $subEventType,
        public NormalizedTransactionType $transactionType,
        public ?string $businessAmount,
        public ?string $baseAmount,
        public ?CarbonImmutable $occurredAt,
    ) {}

    public function payloadFingerprint(): string
    {
        return hash('sha256', json_encode([
            'provider_event_id' => $this->providerEventId,
            'provider_transaction_id' => $this->providerTransactionId,
            'event_type' => 'Transaction',
            'sub_event_type' => $this->subEventType,
            'request_type' => 'U',
            'tpn' => $this->tpn,
            'term_id' => $this->termId,
            'transaction_type' => $this->transactionType->value,
            'business_amount' => $this->businessAmount,
            'base_amount' => $this->baseAmount,
            'occurred_at' => $this->occurredAt?->toIso8601String(),
        ], JSON_THROW_ON_ERROR));
    }

    /** @return array<string, mixed> */
    public function receiptAttributes(): array
    {
        return [
            'provider_event_id' => $this->providerEventId,
            'provider_transaction_id' => $this->providerTransactionId,
            'event_type' => 'Transaction',
            'sub_event_type' => $this->subEventType,
            'request_type' => 'U',
            'tpn' => $this->tpn,
            'term_id' => $this->termId,
            'transaction_type' => $this->transactionType->value,
            'business_amount' => $this->businessAmount,
            'base_amount' => $this->baseAmount,
            'occurred_at' => $this->occurredAt,
            'status' => IpospaysFeedEventStatus::Authenticated->value,
            'payload_fingerprint' => $this->payloadFingerprint(),
            'financial_fingerprint' => null,
        ];
    }
}
