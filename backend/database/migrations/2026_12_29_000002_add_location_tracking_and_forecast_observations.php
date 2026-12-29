<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('locations', function (Blueprint $table) {
            $table->string('tracking_mode', 16)->default('live')->index();
        });

        Schema::create('forecast_observations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('location_id')->nullable()->constrained('locations')->restrictOnDelete();
            $table->string('source_sheet', 32);
            $table->unsignedInteger('source_row');
            $table->string('source_key', 64)->unique();
            $table->string('source_fingerprint', 64);
            $table->string('source_location', 255);
            $table->date('observed_date')->nullable();
            $table->time('observed_time')->nullable();
            $table->unsignedInteger('quantity')->nullable();
            $table->string('review_reason', 64)->nullable();
            $table->timestamps();

            $table->index(['location_id', 'observed_date']);
            $table->index('review_reason');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('forecast_observations');
        Schema::table('locations', function (Blueprint $table) {
            $table->dropColumn('tracking_mode');
        });
    }
};
