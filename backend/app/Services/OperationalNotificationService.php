<?php

namespace App\Services;

use App\Enums\LocationRouteType;
use App\Enums\LocationTrackingMode;
use App\Enums\TrailerLoadStatus;
use App\Enums\UserRole;
use App\Jobs\SendTrailerLoadMilestoneNotification;
use App\Models\Location;
use App\Models\TrailerLoad;
use App\Models\TrailerLoadMilestoneNotification;
use App\Models\User;
use App\Notifications\RouteAssignmentNotice;
use App\Notifications\WarehouseCountConfirmed;
use App\Notifications\WarehouseLoadPending;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Throwable;

class OperationalNotificationService
{
    public function notifyThresholdIfReached(TrailerLoad $load, string $unitDelta): void
    {
        $load = TrailerLoad::query()->with('location:id,name,haul_threshold,early_warning_threshold,route_type,dedicated_driver_id')
            ->whereKey($load->getKey())->lockForUpdate()->firstOrFail();
        if ($load->status !== TrailerLoadStatus::Active || bccomp($unitDelta, '0', 8) <= 0) {
            return;
        }

        $units = $load->operationalUnits();
        $previous = bcsub($units, $unitDelta, 8);
        $haul = (string) $load->location->haul_threshold;
        $warning = $load->location->early_warning_threshold;
        if ($warning === null && bccomp($haul, '60', 8) > 0) {
            $warning = '60.00';
        }

        if ($warning !== null && $load->early_warning_notified_at === null
            && bccomp($previous, (string) $warning, 8) < 0
            && bccomp($units, (string) $warning, 8) >= 0) {
            $load->update(['early_warning_notified_at' => now()]);
            $this->recordMilestone($load, 'early_warning', $units, (string) $warning);
        }

        if ($load->threshold_notified_at === null && bccomp($units, $haul, 8) >= 0) {
            $load->update(['threshold_notified_at' => now()]);
            $this->recordMilestone($load, 'ready', $units, $haul);
        }
    }

    /** @param array<string, mixed> $projection */
    public function notifyForecastThresholds(TrailerLoad $load, array $projection): void
    {
        if (($projection['status'] ?? null) !== 'estimated' || $projection['estimated_units'] === null) {
            return;
        }

        DB::transaction(function () use ($load, $projection): void {
            $locked = TrailerLoad::query()->with('location')
                ->whereKey($load->getKey())->lockForUpdate()->firstOrFail();
            if ($locked->status !== TrailerLoadStatus::Active
                || $locked->location->tracking_mode !== LocationTrackingMode::Forecast) {
                return;
            }

            $units = (string) $projection['estimated_units'];
            $haul = (string) $locked->location->haul_threshold;
            $warning = $locked->location->early_warning_threshold;
            if ($warning === null && bccomp($haul, '60', 2) > 0) {
                $warning = '60.00';
            }
            if ($warning !== null && bccomp($units, (string) $warning, 2) >= 0) {
                $this->recordMilestone($locked, 'forecast_early_warning', $units, (string) $warning);
            }
            if (bccomp($units, $haul, 2) >= 0) {
                $this->recordMilestone($locked, 'forecast_ready', $units, $haul);
            }
        }, 3);
    }

    private function recordMilestone(TrailerLoad $load, string $milestone, string $units, string $milestoneThreshold): void
    {
        $drivers = $this->loadDriverRecipients($load)->filter(fn (User $user) => filled($user->email));
        $recipients = $this->activeUsers([UserRole::OwnerAdmin])
            ->merge($drivers)->filter(fn (User $user) => filled($user->email))->unique('id');
        if ($drivers->isEmpty()) {
            TrailerLoadMilestoneNotification::query()->firstOrCreate(
                ['trailer_load_id' => $load->getKey(), 'milestone' => $milestone, 'recipient_key' => 'no_eligible_driver'],
                [
                    'recipient_user_id' => null, 'status' => 'pending', 'units_at_trigger' => $units,
                    'milestone_threshold' => $milestoneThreshold,
                    'location_name' => $load->location->name,
                    'haul_threshold' => $load->location->haul_threshold,
                ],
            );
        }

        foreach ($recipients as $recipient) {
            $record = TrailerLoadMilestoneNotification::query()->firstOrCreate(
                [
                    'trailer_load_id' => $load->getKey(),
                    'milestone' => $milestone,
                    'recipient_key' => 'user:'.$recipient->getKey(),
                ],
                [
                    'recipient_user_id' => $recipient->getKey(), 'status' => 'pending',
                    'units_at_trigger' => $units, 'milestone_threshold' => $milestoneThreshold,
                    'location_name' => $load->location->name,
                    'haul_threshold' => $load->location->haul_threshold,
                ],
            );

            if (! $record->wasRecentlyCreated) {
                continue;
            }

            DB::afterCommit(function () use ($record): void {
                try {
                    SendTrailerLoadMilestoneNotification::dispatch($record->getKey());
                } catch (Throwable $exception) {
                    Log::warning('Trailer milestone email queue dispatch failed', [
                        'notification_id' => $record->getKey(),
                        'exception_class' => $exception::class,
                    ]);
                }
            });
        }
    }

    public function notifyWarehousePending(TrailerLoad $load): void
    {
        $load->loadMissing('location:id,name,tracking_mode', 'committedDriver:id,name');
        if ($load->status !== TrailerLoadStatus::PendingWarehouseCount || $load->warehouse_notified_at !== null) {
            return;
        }
        $load->update(['warehouse_notified_at' => now()]);
        $isForecast = $load->location->tracking_mode === LocationTrackingMode::Forecast;
        $notification = new WarehouseLoadPending(
            $load->getKey(), $load->location->name,
            $load->swapped_at?->toIso8601String() ?? now()->toIso8601String(),
            $load->committedDriver?->name ?? 'Unassigned',
            $isForecast ? ($load->forecast_snapshot['estimated_units'] ?? 'Unavailable') : $load->operationalUnits(),
            $isForecast,
        );
        DB::afterCommit(fn () => Notification::send(
            $this->activeUsers([UserRole::WarehouseStaff, UserRole::OwnerAdmin]), $notification,
        ));
    }

    public function notifyWarehouseConfirmed(TrailerLoad $load): void
    {
        $load->loadMissing('location:id,name,tracking_mode');
        if ($load->status !== TrailerLoadStatus::Completed || $load->warehouse_confirmed_notified_at !== null) {
            return;
        }
        $load->update(['warehouse_confirmed_notified_at' => now()]);
        $isForecast = $load->location->tracking_mode === LocationTrackingMode::Forecast;
        $notification = new WarehouseCountConfirmed(
            $load->getKey(), $load->location->name,
            $isForecast ? ($load->forecast_snapshot['estimated_units'] ?? 'Unavailable') : $load->operationalUnits(),
            (int) $load->warehouse_actual_count,
            $isForecast ? ($load->forecastVariance() ?? 'Unavailable') : (string) $load->warehouseVariance(),
            $load->warehouse_confirmed_at->toIso8601String(), $isForecast,
        );
        DB::afterCommit(fn () => Notification::send($this->activeUsers([UserRole::OwnerAdmin]), $notification));
    }

    public function notifyOpenRouteClaimed(TrailerLoad $load, User $driver): void
    {
        $notification = new RouteAssignmentNotice(
            $load->location->name, $load->getKey(), 'Open route claimed',
            "{$driver->name} claimed this active trailer/load.",
        );
        DB::afterCommit(fn () => Notification::send($this->activeUsers([UserRole::OwnerAdmin]), $notification));
    }

    public function notifyDedicatedDriverChanged(Location $location, ?int $oldDriverId, ?int $newDriverId, ?int $loadId = null): void
    {
        if ($oldDriverId === $newDriverId) {
            return;
        }
        $name = $location->name;
        DB::afterCommit(function () use ($name, $loadId, $oldDriverId, $newDriverId) {
            foreach ([[$oldDriverId, 'removed from'], [$newDriverId, 'assigned to']] as [$driverId, $action]) {
                if ($driverId === null) {
                    continue;
                }
                $driver = User::query()->whereKey($driverId)->where('role', UserRole::Driver->value)
                    ->where('is_active', true)->first();
                if ($driver) {
                    $scope = $loadId === null ? 'dedicated route configuration for future loads' : "trailer/load #{$loadId}";
                    $driver->notify(new RouteAssignmentNotice($name, $loadId, 'Driver assignment changed',
                        "You were {$action} the {$scope}."));
                }
            }
        });
    }

    private function loadDriverRecipients(TrailerLoad $load)
    {
        $driverId = $load->committed_driver_id ?? ($load->location->route_type === LocationRouteType::Dedicated
            ? $load->location->dedicated_driver_id : null);
        if ($driverId !== null) {
            return User::query()->whereKey($driverId)->where('role', UserRole::Driver->value)
                ->where('is_active', true)->get();
        }
        if ($load->location->route_type === LocationRouteType::Open) {
            return $this->activeUsers([UserRole::Driver]);
        }

        return collect();
    }

    private function activeUsers(array $roles)
    {
        return User::query()->whereIn('role', array_map(fn (UserRole $role) => $role->value, $roles))
            ->where('is_active', true)->get();
    }
}
