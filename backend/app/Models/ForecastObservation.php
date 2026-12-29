<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ForecastObservation extends Model
{
    protected $fillable = [
        'location_id', 'source_sheet', 'source_row', 'source_key',
        'source_fingerprint', 'source_location', 'observed_date',
        'observed_time', 'quantity', 'review_reason',
    ];

    protected function casts(): array
    {
        return ['observed_date' => 'date'];
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(Location::class);
    }
}
