<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class IpospaysFeedAttempt extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'request_id', 'feed_event_id', 'provider_event_id', 'provider_transaction_id',
        'tpn', 'term_id', 'request_type', 'processing_stage', 'code', 'http_status', 'created_at',
        'payload_bytes', 'payload_sha256', 'sanitized_payload', 'comparison_reason', 'comparison_details',
    ];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime', 'http_status' => 'integer',
            'comparison_details' => 'array',
        ];
    }

    public function event(): BelongsTo
    {
        return $this->belongsTo(IpospaysFeedEvent::class, 'feed_event_id');
    }
}
