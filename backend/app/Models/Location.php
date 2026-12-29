<?php

namespace App\Models;

use App\Enums\LocationRouteType;
use App\Enums\LocationTrackingMode;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Location extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'tracking_mode',
        'unit_price',
        'haul_threshold',
        'early_warning_threshold',
        'route_type',
        'dedicated_driver_id',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'unit_price' => 'decimal:2',
            'haul_threshold' => 'decimal:2',
            'early_warning_threshold' => 'decimal:2',
            'route_type' => LocationRouteType::class,
            'tracking_mode' => LocationTrackingMode::class,
            'is_active' => 'boolean',
        ];
    }

    public function dedicatedDriver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'dedicated_driver_id');
    }

    public function terminals(): HasMany
    {
        return $this->hasMany(DejavooTerminal::class);
    }

    public function trailerLoads(): HasMany
    {
        return $this->hasMany(TrailerLoad::class);
    }

    public function normalizedTransactions(): HasMany
    {
        return $this->hasMany(NormalizedTransaction::class);
    }

    public function priceHistory(): HasMany
    {
        return $this->hasMany(LocationPriceHistory::class);
    }

    public function forecastObservations(): HasMany
    {
        return $this->hasMany(ForecastObservation::class);
    }
}
