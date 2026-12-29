<?php

namespace App\Console\Commands;

use App\Services\ForecastIncomingImporter;
use Illuminate\Console\Command;
use Throwable;

class ImportForecastIncoming extends Command
{
    protected $signature = 'forecast:import-incoming {file : Path to the Spring Back workbook}';

    protected $description = 'Import unambiguous INCOMING history into the isolated forecasting dataset';

    public function handle(ForecastIncomingImporter $importer): int
    {
        try {
            $counts = $importer->import($this->argument('file'));
        } catch (Throwable $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        foreach ($counts as $label => $count) {
            $this->line("{$label}: {$count}");
        }
        $this->comment('Review rows are retained separately; no payment or operational load records were created.');

        return self::SUCCESS;
    }
}
