<?php

namespace App\Console\Commands;

use App\Enums\LocationTrackingMode;
use App\Enums\TrailerLoadStatus;
use App\Models\TrailerLoad;
use App\Services\ForecastEngine;
use App\Services\OperationalNotificationService;
use Illuminate\Console\Command;

class RefreshForecasts extends Command
{
    protected $signature = 'forecast:refresh';

    protected $description = 'Evaluate active historical forecasts and queue one-time estimated threshold notices';

    public function handle(ForecastEngine $engine, OperationalNotificationService $notifications): int
    {
        $checked = 0;
        TrailerLoad::query()
            ->where('status', TrailerLoadStatus::Active->value)
            ->whereHas('location', fn ($query) => $query->where('tracking_mode', LocationTrackingMode::Forecast->value)->where('is_active', true))
            ->with('location')
            ->chunkById(100, function ($loads) use ($engine, $notifications, &$checked): void {
                foreach ($loads as $load) {
                    $prediction = $engine->forLoad($load);
                    if ($prediction !== null) {
                        $notifications->notifyForecastThresholds($load, $prediction);
                        $checked++;
                    }
                }
            });

        $this->info("Forecast loads evaluated: {$checked}");

        return self::SUCCESS;
    }
}
