<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TrailerLoadMilestoneNotification extends Model
{
    protected $fillable = [
        'trailer_load_id', 'recipient_user_id', 'recipient_key', 'milestone', 'status',
        'units_at_trigger', 'milestone_threshold', 'location_name', 'haul_threshold', 'attempts', 'sent_at',
    ];

    protected function casts(): array
    {
        return [
            'units_at_trigger' => 'decimal:8',
            'milestone_threshold' => 'decimal:2',
            'haul_threshold' => 'decimal:2',
            'sent_at' => 'datetime',
        ];
    }

    public function trailerLoad(): BelongsTo
    {
        return $this->belongsTo(TrailerLoad::class);
    }

    public function recipient(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recipient_user_id');
    }
}
