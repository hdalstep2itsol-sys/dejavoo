<?php

namespace App\Http\Resources;

use App\Enums\LocationTrackingMode;
use App\Enums\TrailerLoadStatus;
use App\Services\ForecastEngine;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TrailerLoadResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $isForecast = $this->whenLoaded('location', fn () => $this->location->tracking_mode === LocationTrackingMode::Forecast, false);
        $forecast = $isForecast
            ? ($this->status === TrailerLoadStatus::Active
                ? app(ForecastEngine::class)->forLoad($this->resource)
                : $this->forecast_snapshot)
            : null;

        return [
            'id' => $this->id,
            'location_id' => $this->location_id,
            'status' => $this->status->value,
            'trailer_id' => $this->trailer_id,
            'started_at' => $this->started_at?->toIso8601String(),
            'calculated_units' => $this->calculatedUnits(),
            'manual_adjustment_units' => $this->manualAdjustmentUnits(),
            'operational_units' => $this->operationalUnits(),
            'tracking_mode' => $isForecast ? 'forecast' : 'live',
            'forecast' => $forecast,
            'operational_status' => $this->whenLoaded(
                'location',
                fn () => $this->operationalStatus(),
            ),
            'progress_percentage' => $this->whenLoaded(
                'location',
                fn () => $this->progressPercentage(),
            ),
            'location' => $this->whenLoaded('location', fn () => [
                'id' => $this->location->id,
                'name' => $this->location->name,
                'route_type' => $this->location->route_type->value,
                'haul_threshold' => $this->location->haul_threshold,
                'tracking_mode' => $this->location->tracking_mode->value,
            ]),
            'created_by' => $this->whenLoaded('createdBy', fn () => [
                'id' => $this->createdBy->id,
                'name' => $this->createdBy->name,
                'email' => $this->createdBy->email,
                'is_active' => (bool) $this->createdBy->is_active,
            ]),
            'committed_driver' => $this->whenLoaded(
                'committedDriver',
                fn () => $this->committedDriver
                    ? [
                        'id' => $this->committedDriver->id,
                        'name' => $this->committedDriver->name,
                        'email' => $this->committedDriver->email,
                        'is_active' => (bool) $this->committedDriver->is_active,
                    ]
                    : null,
            ),
            'commitment_source' => $this->commitment_source?->value,
            'committed_at' => $this->committed_at?->toIso8601String(),
            'committed_by' => $this->whenLoaded(
                'committedBy',
                fn () => $this->committedBy
                    ? [
                        'id' => $this->committedBy->id,
                        'name' => $this->committedBy->name,
                        'email' => $this->committedBy->email,
                        'is_active' => (bool) $this->committedBy->is_active,
                    ]
                    : null,
            ),
            'swapped_at' => $this->swapped_at?->toIso8601String(),
            'swapped_by' => $this->whenLoaded(
                'swappedBy',
                fn () => $this->swappedBy
                    ? [
                        'id' => $this->swappedBy->id,
                        'name' => $this->swappedBy->name,
                        'email' => $this->swappedBy->email,
                        'is_active' => (bool) $this->swappedBy->is_active,
                    ]
                    : null,
            ),
            'warehouse_actual_count' => $this->warehouse_actual_count,
            'warehouse_variance' => $this->warehouseVariance(),
            'forecast_variance' => $this->forecastVariance(),
            'warehouse_notes' => $this->warehouse_notes,
            'warehouse_confirmed_at' => $this->warehouse_confirmed_at?->toIso8601String(),
            'warehouse_confirmed_by' => $this->whenLoaded(
                'warehouseConfirmedBy',
                fn () => $this->warehouseConfirmedBy
                    ? [
                        'id' => $this->warehouseConfirmedBy->id,
                        'name' => $this->warehouseConfirmedBy->name,
                        'email' => $this->warehouseConfirmedBy->email,
                        'is_active' => (bool) $this->warehouseConfirmedBy->is_active,
                    ]
                    : null,
            ),
            'milestone_notifications' => $this->whenLoaded('milestoneNotifications', fn () => $this->milestoneNotifications->map(fn ($notification) => [
                'id' => $notification->id,
                'milestone' => $notification->milestone,
                'status' => $notification->status,
                'units_at_trigger' => $notification->units_at_trigger,
                'milestone_threshold' => $notification->milestone_threshold,
                'recipient' => $notification->recipient ? [
                    'name' => $notification->recipient->name,
                    'email' => $notification->recipient->email,
                    'is_active' => (bool) $notification->recipient->is_active,
                ] : null,
                'sent_at' => $notification->sent_at?->toIso8601String(),
            ]),
            ),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
